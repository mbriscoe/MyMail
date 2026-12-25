package uk.co.mymail.android;

import android.app.AlertDialog;
import android.content.*;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.text.InputType;
import android.view.*;
import android.widget.*;
import androidx.core.content.FileProvider;
import java.io.*;
import java.security.MessageDigest;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

/** Foreground-only update checks. The Android installer makes the final decision. */
final class AppUpdates {
    private static final String KEY="githubUpdates";
    private static final String CERT="3a73a6c8a7fcd85d837907688abab4db89b09afc9a99e8908f28a611f167eb3d";
    private static final String CONNECT="https://github.com/settings/personal-access-tokens/new"
        +"?name=MyMail+updates&target_name=mbriscoe&expires_in=90&actions=read";
    private static final long INTERVAL=15*60_000L;
    private static final AtomicBoolean checking=new AtomicBoolean();
    private final MainActivity ui;
    private final Vault vault;
    private final SharedPreferences settings;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final GitHubBuilds github=new GitHubBuilds();
    private boolean foreground,waitingForPermission,dialogShowing;
    private long lastCheck;
    private File ready;
    private String readyVersion,notice;
    private long readyId;
    private final Runnable tick=this::tick;
    AppUpdates(MainActivity activity,Vault store){
        ui=activity;vault=store;settings=ui.getSharedPreferences("updateSettings",Context.MODE_PRIVATE);
    }
    void resume(){
        foreground=true;
        if(SystemClock.elapsedRealtime()-lastCheck>60_000L)lastCheck=0;
        if(waitingForPermission){
            waitingForPermission=false;
            if(ui.getPackageManager().canRequestPackageInstalls())launch();
            else {ready=null;ui.toast("Installation permission was not granted. Use App updates to retry.");}
        }
        handler.postDelayed(tick,2000);
    }
    void pause(){foreground=false;handler.removeCallbacks(tick);}
    void destroy(){pause();github.cancel();worker.shutdown();}
    private void tick(){
        if(!foreground||ui.isDestroyed())return;
        handler.removeCallbacks(tick);
        long now=SystemClock.elapsedRealtime();
        if(ui.canPresentUpdate()&&!dialogShowing&&ui.hasWindowFocus()){
            if(ready!=null)offer();
            else if(notice!=null){
                String text=notice;notice=null;ui.alert("App updates",text);
            }else if(settings.getBoolean("auto",false)&&(lastCheck==0||now-lastCheck>=INTERVAL)){
                check(null,false);
            }
        }
        handler.postDelayed(tick,ready!=null||notice!=null?2500:30000);
    }
    void menu(){
        if(checking.get()){ui.toast("Checking for updates…");return;}
        if(ready!=null){offer();return;}
        boolean connected=settings.getBoolean("connected",false);
        if(!connected){connect();return;}
        boolean auto=settings.getBoolean("auto",false);
        String[] options={"Check for updates now",auto?"Turn off automatic downloads":"Turn on automatic downloads",
            "Reconnect GitHub","Disconnect GitHub"};
        new AlertDialog.Builder(ui).setTitle("MyMail "+version()).setItems(options,(dialog,index)->{
            if(index==0)check(null,true);
            if(index==1){
                settings.edit().putBoolean("auto",!auto).apply();
                if(!auto)check(null,true);
            }
            if(index==2)connect();
            if(index==3){
                try{
                    vault.put(KEY,"");
                    settings.edit().clear().apply();
                    clearFiles();
                    ui.toast("GitHub disconnected on this phone.");
                }catch(Exception e){ui.alert("App updates","Could not remove the saved connection.");}
            }
        }).show();
    }
    private String version(){
        try{return ui.getPackageManager().getPackageInfo(ui.getPackageName(),0).versionName;}
        catch(PackageManager.NameNotFoundException ex){return "";}
    }
    private void connect(){
        LinearLayout panel=ui.column();ui.pad(panel,22,8,22,0);
        TextView instructions=new TextView(ui);
        instructions.setText("Sign in to GitHub and create a fine-grained token. Choose Only select repositories, select MyMail, and give Actions read-only access. Paste the token below. It stays encrypted on this phone.\n\nWhen MyMail is open, it will check for builds and download updates. Android asks before installation.");
        ui.fill(panel,instructions);
        Button login=new Button(ui);login.setText("Sign in on GitHub");login.setAllCaps(false);
        login.setOnClickListener(v->{
            try{ui.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(CONNECT)).addCategory(Intent.CATEGORY_BROWSABLE));}
            catch(ActivityNotFoundException e){ui.toast("Open GitHub in a browser to create your token.");}
        });
        ui.fill(panel,login);
        EditText token=new EditText(ui);
        token.setHint("Fine-grained GitHub token");token.setSingleLine(true);
        token.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        token.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);token.setSaveEnabled(false);
        ui.fill(panel,token);
        AlertDialog dialog=new AlertDialog.Builder(ui).setTitle("App updates").setView(ui.scroll(panel))
            .setNegativeButton("Cancel",null).setPositiveButton("Connect & check",null).create();
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.setOnDismissListener(d->token.setText(""));
        dialog.show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String value=token.getText().toString().trim();
            if(!value.matches("github_pat_[A-Za-z0-9_]{20,240}")){
                token.setError("Enter a fine-grained token from GitHub.");return;
            }
            dialog.dismiss();check(value,true);
        });
    }
    private File folder(){return new File(ui.getCacheDir(),"verified-updates");}
    private void clearFiles(){
        File[] list=folder().listFiles();
        if(list!=null)for(File file:list)file.delete();
    }
    private void check(String candidate,boolean manual){
        if(!checking.compareAndSet(false,true))return;
        lastCheck=SystemClock.elapsedRealtime();
        if(manual)ui.toast("Checking GitHub for MyMail updates…");
        worker.execute(()->{
            File apk=null;
            long artifactId=0;
            String next=null,info=null;
            try{
                String token=candidate==null?vault.get(KEY,""):candidate;
                if(token.isEmpty())throw new GitHubBuilds.Problem("Reconnect GitHub under App updates.");
                GitHubBuilds.Artifact artifact=github.latest(token);
                PackageInfo installed=ui.getPackageManager().getPackageInfo(ui.getPackageName(),0);
                String seen=artifact.id+"-"+versionCode(installed);
                artifactId=artifact.id;
                boolean deferred=!manual&&settings.getLong("deferredId",0)==artifact.id
                    &&System.currentTimeMillis()<settings.getLong("deferredUntil",0);
                if(!deferred&&(candidate!=null||!seen.equals(settings.getString("current","")))){
                    if(!folder().isDirectory()&&!folder().mkdirs())throw new IOException();
                    clearFiles();
                    File file=new File(folder(),"MyMail-"+artifact.id+".apk");
                    github.download(artifact,token,file);
                    PackageInfo archive=inspect(file);
                    if(versionCode(archive)>versionCode(installed)){
                        apk=file;next=archive.versionName;
                        settings.edit().putString("current",artifact.id+"-"+versionCode(archive)).apply();
                    }else{
                        file.delete();settings.edit().putString("current",seen).apply();
                    }
                }
                if(candidate!=null){
                    vault.put(KEY,candidate);
                    settings.edit().putBoolean("connected",true).putBoolean("auto",true).apply();
                }
                if(manual&&apk==null)info=(candidate==null?"":"GitHub connected. ")+"MyMail is up to date.";
            }catch(GitHubBuilds.Problem ex){
                clearFiles();apk=null;info=ex.getMessage();
            }catch(Exception ex){
                clearFiles();apk=null;
                if(manual)info="Update check failed. Check your internet connection and GitHub access, then try again.";
            }finally{
                checking.set(false);
            }
            final long id=artifactId;final File verified=apk;final String name=next,report=info;
            handler.post(()->{
                if(ui.isDestroyed()||ui.isFinishing())return;
                ready=verified;readyVersion=name;readyId=id;
                if(manual)notice=report;
                else if(report!=null&&foreground)ui.toast(report);
                if(foreground)tick();
            });
        });
    }
    static long versionCode(PackageInfo pkg){
        return Build.VERSION.SDK_INT>=28?pkg.getLongVersionCode():pkg.versionCode;
    }
    private PackageInfo inspect(File file)throws Exception{
        int flags=Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;
        PackageInfo archive=ui.getPackageManager().getPackageArchiveInfo(file.getAbsolutePath(),flags);
        if(archive!=null&&ui.getPackageName().equals(archive.packageName)){
            Signature[] signers=Build.VERSION.SDK_INT>=28?
                (archive.signingInfo==null?null:archive.signingInfo.getApkContentsSigners()):archive.signatures;
            if(signers!=null&&signers.length==1){
                byte[] fingerprint=MessageDigest.getInstance("SHA-256").digest(signers[0].toByteArray());
                if(CERT.equals(GitHubBuilds.hex(fingerprint)))return archive;
            }
        }
        throw new GitHubBuilds.Problem("This build does not match the MyMail app and signing certificate. Installation stopped.");
    }
    private void offer(){
        if(dialogShowing||waitingForPermission||ready==null)return;
        dialogShowing=true;
        AlertDialog dialog=new AlertDialog.Builder(ui).setTitle("Update MyMail to "+readyVersion+"?")
            .setMessage("The download and signing certificate were verified. Android will ask you to confirm the update.")
            .setNegativeButton("Later",(d,i)->settings.edit().putLong("deferredId",readyId)
                .putLong("deferredUntil",System.currentTimeMillis()+86400000L).apply())
            .setPositiveButton("Install",(d,i)->{
                if(ui.getPackageManager().canRequestPackageInstalls()){launch();return;}
                try{
                    waitingForPermission=true;
                    ui.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:"+ui.getPackageName())));
                }catch(ActivityNotFoundException e){
                    waitingForPermission=false;ui.toast("Open Android settings to allow installs from MyMail.");
                }
            }).create();
        dialog.setOnDismissListener(d->{
            dialogShowing=false;
            if(!waitingForPermission){ready=null;lastCheck=SystemClock.elapsedRealtime();}
        });
        dialog.show();
    }
    private void launch(){
        File file=ready;ready=null;
        if(file==null||!file.isFile()){ui.toast("Use App updates to download again.");return;}
        try{
            Uri uri=FileProvider.getUriForFile(ui,ui.getPackageName()+".updates",file);
            Intent install=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            ui.startActivity(install);
        }catch(ActivityNotFoundException|IllegalArgumentException|SecurityException e){
            ui.alert("App updates","Android could not open the package installer.");
        }
    }
}
