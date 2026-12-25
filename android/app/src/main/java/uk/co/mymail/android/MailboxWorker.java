package uk.co.mymail.android;

import android.os.Handler;
import android.os.Looper;
import com.sun.mail.imap.IMAPFolder;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.*;
import java.util.function.BiConsumer;
import javax.mail.*;

/** One ordered queue per account. All IMAP handles stay on its worker thread. */
final class MailboxWorker {
    private final Account account;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final ScheduledThreadPoolExecutor serial=new ScheduledThreadPoolExecutor(1);
    private ScheduledFuture<?> expiry;
    private Store store;
    private IMAPFolder selected;
    private final Map<String,String> destinations=new HashMap<>();
    int revision;
    int refreshId;
    boolean refreshing;
    MailboxWorker(Account account){
        this.account=account;
        serial.setRemoveOnCancelPolicy(true);
        serial.setExecuteExistingDelayedTasksAfterShutdownPolicy(false);
    }
    interface Request<T>{T run()throws Exception;}
    <T>void submit(Request<T> request,BiConsumer<T,Exception> complete){
        serial.execute(()->{
            if(expiry!=null)expiry.cancel(false);
            try{
                T result=request.run();
                main.post(()->complete.accept(result,null));
            }catch(Exception error){
                main.post(()->complete.accept(null,error));
                disconnect();
            }finally{
                if(!serial.isShutdown()){
                    try{expiry=serial.schedule(this::disconnect,60,TimeUnit.SECONDS);}
                    catch(RejectedExecutionException ignored){/* close already queued */}
                }
            }
        });
    }
    void release(){serial.execute(this::disconnect);}
    void close(){release();serial.shutdown();}
    private void deselect(){
        IMAPFolder previous=selected;selected=null;
        if(previous!=null)try{previous.close(false);}catch(Exception ignored){}
    }
    private void disconnect(){
        deselect();
        Store previous=store;store=null;destinations.clear();
        if(previous!=null)try{previous.close();}catch(Exception ignored){}
    }
    private Store connection()throws Exception{
        if(store==null)store=MailService.connect(account);
        return store;
    }
    MailService.FolderPage list(String folder)throws Exception{
        deselect();
        return MailService.list(connection(),account,folder);
    }
    private Message find(MailService.Item item)throws Exception{
        if(!account.id.equals(item.account.id))throw new MessagingException("Account changed");
        if(selected==null||!selected.getFullName().equals(item.folder)){
            deselect();
            selected=(IMAPFolder)connection().getFolder(item.folder);
            selected.open(Folder.READ_WRITE);
        }
        if(selected.getUIDValidity()!=item.validity)throw new MessagingException("Folder changed");
        Message message=selected.getMessageByUID(item.uid);
        if(message==null)throw new MessagingException("Message no longer available");
        return message;
    }
    MailBody body(MailService.Item item)throws Exception{
        // Retrying an interrupted read is safe. Never repeat an uncertain move.
        try{return MailBody.read(find(item));}
        catch(StoreClosedException|FolderClosedException closed){
            disconnect();return MailBody.read(find(item));
        }
    }
    boolean flag(MailService.Item item,Flags.Flag flag,boolean value)throws Exception{
        find(item).setFlag(flag,value);return true;
    }
    boolean move(MailService.Item item,String target)throws Exception{
        Message message=find(item);
        String name=destinations.get(target);
        if(name==null){name=MailService.folder(store,target);destinations.put(target,name);}
        if(name.equals(selected.getFullName()))throw new MessagingException("Same folder");
        Folder dest=store.getFolder(name);
        selected.moveMessages(new Message[]{message},dest);
        return true;
    }
}
