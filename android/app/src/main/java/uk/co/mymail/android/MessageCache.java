package uk.co.mymail.android;

import android.content.Context;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.*;

/** Private, bounded cache. A miss, corruption or storage failure always falls back to IMAP. */
final class MessageCache {
    static final int MAX_ENTRY=2*MailBody.MB;
    private static final long LIMIT=48L*MailBody.MB, MAX_AGE=7L*24*60*60*1000;
    private static final Object LOCK=new Object();
    private static volatile long generation;
    private final File dir;
    private final Vault vault;

    MessageCache(Context context){
        dir=new File(context.getCacheDir(),"mail-bodies-v1");
        vault=new Vault(context);
    }
    static long generation(){return generation;}
    static String identity(MailService.Item item){
        return item.account.id+":"+item.folder.length()+":"+item.folder+":"+item.validity+":"+item.uid;
    }
    private File path(MailService.Item item)throws Exception{
        byte[] hash=MessageDigest.getInstance("SHA-256").digest(identity(item).getBytes(StandardCharsets.UTF_8));
        return new File(dir,Base64.getUrlEncoder().withoutPadding().encodeToString(hash));
    }
    private static void bytes(DataOutputStream out,byte[] value)throws IOException{
        out.writeInt(value.length);out.write(value);
    }
    private static byte[] bytes(DataInputStream in)throws IOException{
        int n=in.readInt();
        if(n<0||n>MAX_ENTRY||n>in.available())throw new IOException("Invalid cache entry");
        byte[] value=new byte[n];in.readFully(value);return value;
    }
    static byte[] encode(MailBody body)throws IOException{
        ByteArrayOutputStream buffer=new ByteArrayOutputStream();
        try(DataOutputStream out=new DataOutputStream(buffer)){
            out.writeBoolean(body.plain);
            bytes(out,body.html.getBytes(StandardCharsets.UTF_8));
            bytes(out,body.quote.getBytes(StandardCharsets.UTF_8));
            out.writeInt(body.images.size());
            for(Map.Entry<String,MailBody.Image> entry:body.images.entrySet()){
                out.writeUTF(entry.getKey());
                MailBody.Image img=entry.getValue();
                out.writeBoolean(img.remote!=null);
                if(img.remote!=null)out.writeUTF(img.remote);
                else bytes(out,img.data);
            }
        }
        return buffer.toByteArray();
    }
    static MailBody decode(byte[] data)throws IOException{
        MailBody body=new MailBody();
        try(DataInputStream in=new DataInputStream(new ByteArrayInputStream(data))){
            body.plain=in.readBoolean();
            body.html=new String(bytes(in),StandardCharsets.UTF_8);
            body.quote=new String(bytes(in),StandardCharsets.UTF_8);
            int count=in.readInt();
            if(count<0||count>MailBody.MAX_IMAGES)throw new IOException("Image count");
            for(int i=0;i<count;i++){
                String path=in.readUTF();
                if(!path.equals(MailBody.ORIGIN+"image/"+i))throw new IOException("Invalid image path");
                if(in.readBoolean()){
                    String url=in.readUTF();
                    body.hasRemote=true;
                    body.images.put(path,new MailBody.Image(url,null));
                }else body.images.put(path,new MailBody.Image(null,bytes(in)));
            }
            if(in.available()!=0)throw new IOException("Invalid message length");
        }
        return body;
    }
    MailBody read(MailService.Item item){
        try{
            File file=path(item);
            if(!file.exists()||file.length()>MAX_ENTRY||System.currentTimeMillis()-file.lastModified()>MAX_AGE)return null;
            return decode(vault.openMessage(identity(item),Files.readAllBytes(file.toPath())));
        }catch(Exception ignored){return null;}
    }
    void save(MailService.Item item,MailBody body,long epoch){
        if(epoch!=generation||body.cacheBytes()>MAX_ENTRY)return;
        File temp=null;
        try{
            byte[] data=vault.sealMessage(identity(item),encode(body));
            if(data.length>MAX_ENTRY)return;
            File file=path(item);
            synchronized(LOCK){
                if(generation!=epoch)return;
                if(!dir.isDirectory()&&!dir.mkdirs())return;
                temp=File.createTempFile("mail",".tmp",dir);
                Files.write(temp.toPath(),data);
                Files.move(temp.toPath(),file.toPath(),StandardCopyOption.REPLACE_EXISTING,StandardCopyOption.ATOMIC_MOVE);
                trim();
            }
        }catch(Exception ignored){/* Cache failures must not interrupt reading. */}
        finally{if(temp!=null)temp.delete();}
    }
    private void trim(){
        File[] files=dir.listFiles();
        if(files==null)return;
        Arrays.sort(files,Comparator.comparingLong(File::lastModified).reversed());
        long bytes=0,now=System.currentTimeMillis();
        for(int i=0;i<files.length;i++){
            File f=files[i];
            bytes+=f.length();
            if(i>=240||bytes>LIMIT||now-f.lastModified()>MAX_AGE)f.delete();
        }
    }
    void clear(){
        synchronized(LOCK){
            generation++;
            File[] files=dir.listFiles();
            if(files!=null)for(File f:files)f.delete();
        }
    }
}
