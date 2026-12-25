package uk.co.mymail.android;

import java.io.*;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import okhttp3.*;
import org.json.*;

/** Only GitHub API calls get credentials. Artifact redirects use anonymous GETs. */
final class GitHubBuilds {
    private static final String REPO="mbriscoe/MyMail";
    private static final String API="https://api.github.com/repos/"+REPO+"/actions/";
    private static final int MAX=48*1024*1024;
    private final OkHttpClient http=new OkHttpClient.Builder()
        .followRedirects(false).followSslRedirects(false)
        .cookieJar(CookieJar.NO_COOKIES).callTimeout(90,TimeUnit.SECONDS).build();
    static final class Problem extends IOException {
        Problem(String message){super(message);}
    }
    static final class Artifact {
        final long id; final String digest;
        Artifact(long id,String digest){this.id=id;this.digest=digest;}
    }
    void cancel(){http.dispatcher().cancelAll();}
    static JSONObject selectRun(JSONArray runs)throws JSONException,Problem{
        for(int i=0;i<runs.length();i++){
            JSONObject r=runs.getJSONObject(i);
            JSONObject repo=r.optJSONObject("head_repository");
            if(repo!=null&&REPO.equalsIgnoreCase(repo.optString("full_name"))
                &&"android-preview".equals(r.optString("head_branch"))
                &&".github/workflows/android.yml".equals(r.optString("path"))
                &&("push".equals(r.optString("event"))||"workflow_dispatch".equals(r.optString("event")))
                &&"success".equals(r.optString("conclusion"))&&r.optLong("id")>0)return r;
        }
        throw new Problem("No successful Android builds are available yet.");
    }
    static Artifact selectArtifact(JSONArray list,JSONObject run)throws JSONException,Problem{
        for(int i=0;i<list.length();i++){
            JSONObject a=list.getJSONObject(i);
            if(!"MyMail-debug".equals(a.optString("name"))||a.optBoolean("expired",true))continue;
            JSONObject owner=a.optJSONObject("workflow_run");
            if(owner==null||owner.getLong("id")!=run.getLong("id")
                ||!run.getString("head_sha").equals(owner.getString("head_sha")))continue;
            long size=a.getLong("size_in_bytes"),id=a.getLong("id");
            String digest=a.optString("digest");
            if(size<=0||size>MAX||id<=0||!digest.matches("sha256:[0-9a-f]{64}"))
                throw new Problem("The GitHub build has no valid size or checksum.");
            return new Artifact(id,digest.substring(7));
        }
        throw new Problem("The latest APK is missing or expired. Check again after the next build.");
    }
    private Response api(String suffix,String token)throws IOException{
        Request request=new Request.Builder().url(API+suffix).header("Authorization","Bearer "+token)
            .header("Accept","application/vnd.github+json").header("User-Agent","MyMail-Android").build();
        Response response=http.newCall(request).execute();
        if(response.code()==401||response.code()==403||response.code()==404){
            response.close();
            throw new Problem("GitHub denied access. Check the token expiry and Actions read access for MyMail, or try again later.");
        }
        return response;
    }
    private JSONObject json(String endpoint,String token)throws Exception{
        try(Response response=api(endpoint,token)){
            if(!response.isSuccessful()||response.body()==null)throw new Problem("GitHub could not list builds. Try again later.");
            return new JSONObject(response.body().string());
        }
    }
    Artifact latest(String token)throws Exception{
        JSONObject run=selectRun(json("runs?branch=android-preview&status=success&per_page=10",token).getJSONArray("workflow_runs"));
        return selectArtifact(json("runs/"+run.getLong("id")+"/artifacts",token).getJSONArray("artifacts"),run);
    }
    static boolean isDownload(HttpUrl url){
        if(url==null||!url.isHttps()||url.port()!=443||!url.username().isEmpty()||!url.password().isEmpty())return false;
        String h=url.host();
        return h.endsWith(".blob.core.windows.net")||h.endsWith(".githubusercontent.com")
            ||h.endsWith(".amazonaws.com")||h.equals("github.com");
    }
    void download(Artifact build,String token,File output)throws Exception{
        HttpUrl target;
        try(Response r=api("artifacts/"+build.id+"/zip",token)){
            String location=r.header("Location");
            if(!r.isRedirect()||location==null)throw new Problem("GitHub did not return an APK download.");
            target=r.request().url().resolve(location);
        }
        for(int hop=0;hop<4&&isDownload(target);hop++){
            try(Response r=http.newCall(new Request.Builder().url(target).build()).execute()){
                if(r.isRedirect()&&r.header("Location")!=null){
                    target=target.resolve(r.header("Location"));continue;
                }
                if(!r.isSuccessful()||r.body()==null)break;
                unpack(r.body().byteStream(),build.digest,output);
                return;
            }
        }
        throw new Problem("The GitHub download link was unavailable. Try again later.");
    }
    static String hex(byte[] bytes){
        StringBuilder text=new StringBuilder();
        for(byte value:bytes)text.append(String.format(Locale.ROOT,"%02x",value&255));
        return text.toString();
    }
    private static void copy(InputStream in,OutputStream out)throws IOException{
        byte[] buf=new byte[16384];int size=0,n;
        while((n=in.read(buf))!=-1){
            size+=n;
            if(size>MAX)throw new Problem("Update exceeds the download size limit.");
            out.write(buf,0,n);
        }
        if(size==0)throw new Problem("The update is empty.");
    }
    static void unpack(InputStream source,String expected,File apk)throws Exception{
        File zip=File.createTempFile("build-",".zip",apk.getParentFile());
        boolean complete=false;
        try{
            MessageDigest sha=MessageDigest.getInstance("SHA-256");
            try(OutputStream out=new java.security.DigestOutputStream(new FileOutputStream(zip),sha)){
                copy(source,out);
            }
            if(!expected.equals(hex(sha.digest())))throw new Problem("Update checksum mismatch. Installation stopped.");
            try(ZipInputStream in=new ZipInputStream(new FileInputStream(zip))){
                ZipEntry entry=in.getNextEntry();
                if(entry==null||!"app-debug.apk".equals(entry.getName())||entry.isDirectory())
                    throw new Problem("Unexpected update archive.");
                try(OutputStream out=new FileOutputStream(apk)){copy(in,out);}
                if(in.getNextEntry()!=null)throw new Problem("Unexpected files in the update.");
            }
            complete=true;
        }finally{
            zip.delete();
            if(!complete)apk.delete();
        }
    }
}
