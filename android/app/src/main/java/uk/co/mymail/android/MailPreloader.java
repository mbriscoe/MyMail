package uk.co.mymail.android;

import com.sun.mail.imap.IMAPFolder;
import java.util.*;
import java.util.function.*;
import javax.mail.*;

/** Read-only fetches on a separate connection. User actions never queue behind these. */
final class MailPreloader {
    static final int SINGLE=MailBody.MB,BATCH=4;
    static List<MailService.Item> plan(List<MailService.Item> items,int count,int budget){
        List<MailService.Item> sorted=new ArrayList<>(items);
        sorted.sort((a,b)->a.important==b.important?Long.compare(b.date,a.date):Boolean.compare(b.important,a.important));
        List<MailService.Item> plan=new ArrayList<>();
        for(MailService.Item m:sorted){
            if(plan.size()>=count)break;
            if(m.uid<=0||m.validity<=0||m.size<=0||m.size>SINGLE||m.size>budget)continue;
            plan.add(m);
            budget-=m.size;
        }
        return plan;
    }
    static void warm(MessageCache cache,List<MailService.Item> items,Store reusable,
                     BooleanSupplier active,BiConsumer<MailService.Item,MailBody> ready,long epoch){
        Store store=reusable;
        IMAPFolder folder=null;
        try{
            int index=0;
            while(index<items.size()&&active.getAsBoolean()){
                List<MailService.Item> batch=new ArrayList<>();
                while(index<items.size()&&batch.size()<BATCH&&active.getAsBoolean()){
                    MailService.Item item=items.get(index++);
                    MailBody hit=cache.read(item);
                    if(hit!=null)ready.accept(item,hit);
                    else batch.add(item);
                }
                if(batch.isEmpty()||!active.getAsBoolean())continue;
                MailService.Item first=batch.get(0);
                if(store==null)store=MailService.connect(first.account);
                if(folder==null){
                    folder=(IMAPFolder)store.getFolder(first.folder);
                    folder.open(Folder.READ_ONLY);
                }
                if(!active.getAsBoolean()||folder.getUIDValidity()!=first.validity)return;
                Map<Long,MailService.Item> expected=new HashMap<>();
                long[] ids=new long[batch.size()];
                for(int i=0;i<batch.size();i++){
                    MailService.Item item=batch.get(i);
                    if(!first.account.id.equals(item.account.id)||!first.folder.equals(item.folder)||item.validity!=first.validity)return;
                    ids[i]=item.uid;expected.put(item.uid,item);
                }
                Message[] selected=folder.getMessagesByUID(ids);
                List<Message> found=new ArrayList<>();
                for(Message mail:selected)if(mail!=null&&!mail.isExpunged())found.add(mail);
                if(found.isEmpty()||!active.getAsBoolean())continue;
                FetchProfile profile=new FetchProfile();
                profile.add(IMAPFolder.FetchProfileItem.MESSAGE);
                folder.fetch(found.toArray(new Message[0]),profile);
                for(Message mail:found){
                    if(!active.getAsBoolean())return;
                    MailService.Item item=expected.get(folder.getUID(mail));
                    if(item==null)continue;
                    try{
                        MailBody body=MailBody.read(mail);
                        if(!active.getAsBoolean())return;
                        ready.accept(item,body);
                        cache.save(item,body,epoch);
                    }catch(Exception ignored){/* Leave malformed messages to the on-demand reader. */}
                }
            }
        }catch(Exception ignored){/* Background failure must not disturb normal mailbox actions. */}
        finally{
            if(folder!=null)try{folder.close(false);}catch(Exception ignored){}
            if(reusable==null&&store!=null)try{store.close();}catch(Exception ignored){}
        }
    }
}
