package uk.co.mymail.android;

import android.app.job.*;
import android.content.*;
import android.os.*;
import java.util.concurrent.TimeUnit;
import javax.mail.Store;
import org.json.JSONArray;

public final class InboxPreloadJob extends JobService {
    private static final int ID=31011;
    private static final String OPTION="preloadMail";
    static volatile boolean foreground;
    private volatile Thread running;

    static boolean enabled(Context context){
        return context.getSharedPreferences("mailOptions",MODE_PRIVATE).getBoolean(OPTION,true);
    }
    static void configure(Context context,boolean enabled){
        context.getSharedPreferences("mailOptions",MODE_PRIVATE).edit().putBoolean(OPTION,enabled).apply();
        JobScheduler scheduler=context.getSystemService(JobScheduler.class);
        if(scheduler==null)return;
        if(!enabled){scheduler.cancel(ID);return;}
        if(scheduler.getPendingJob(ID)!=null)return;
        JobInfo job=new JobInfo.Builder(ID,new ComponentName(context,InboxPreloadJob.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_UNMETERED)
            .setRequiresBatteryNotLow(true)
            .setPeriodic(TimeUnit.MINUTES.toMillis(30)).build();
        scheduler.schedule(job);
    }
    private boolean active(long epoch){
        return running==Thread.currentThread()&&!foreground&&epoch==MessageCache.generation()&&enabled(this);
    }
    @Override public boolean onStartJob(JobParameters params){
        if(foreground||!enabled(this))return false;
        running=new Thread(()->{
            Thread owner=Thread.currentThread();
            long epoch=MessageCache.generation();
            try{
                MessageCache disk=new MessageCache(this);
                JSONArray accounts=new JSONArray(new Vault(this).get("accounts","[]"));
                for(int i=0;i<accounts.length()&&active(epoch);i++){
                    Store store=null;
                    try{
                        Account a=Account.from(accounts.getJSONObject(i));
                        store=MailService.connect(a);
                        if(!active(epoch))break;
                        MailService.FolderPage page=MailService.list(store,a,"Inbox");
                        MailPreloader.warm(disk,MailPreloader.plan(page.items,12,3*MailBody.MB),store,
                            ()->active(epoch),(item,body)->{},epoch);
                    }catch(Exception ignored){/* One failed account should not prevent the others. */}
                    finally{if(store!=null)try{store.close();}catch(Exception ignored){}}
                }
            }catch(Exception ignored){/* Try again on the next scheduled run. */}
            finally{
                new Handler(Looper.getMainLooper()).post(()->{
                    if(running==owner){running=null;jobFinished(params,false);}
                });
            }
        },"MyMail inbox preload");
        running.start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters params){
        Thread owner=running;running=null;
        if(owner!=null)owner.interrupt();
        return false;
    }
}
