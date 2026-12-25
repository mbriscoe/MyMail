package uk.co.mymail.android;
import java.util.*;
import javax.mail.*;
import javax.mail.internet.*;
import com.sun.mail.imap.IMAPFolder;
import android.text.Html;

final class MailService {
    static final class Item {
        Account account; String folder, sender, address, subject, preview=""; long uid, validity, date; boolean read, starred;
        String importanceKey;
        boolean important;
    }
    // Prefer the Message-ID from the IMAP envelope so moving mail keeps its local flag.
    // Store only a digest, scoped to this account by the caller.
    static String importanceKey(Item item, Message message) throws java.security.NoSuchAlgorithmException {
        String id=null;
        if(message instanceof MimeMessage){
            try{ id=((MimeMessage)message).getMessageID(); }catch(MessagingException ignored){}
        }
        String identity=id==null||id.trim().isEmpty()
            ? "uid:"+item.folder+":"+item.validity+":"+item.uid
            : "id:"+id.trim();
        byte[] digest=java.security.MessageDigest.getInstance("SHA-256")
            .digest(identity.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        return Base64.getEncoder().encodeToString(digest);
    }
    static Session session(Account a) {
        Properties p=new Properties();
        p.setProperty("mail.imaps.ssl.checkserveridentity","true");
        p.setProperty("mail.imaps.connectiontimeout","15000");
        p.setProperty("mail.imaps.timeout","25000");
        p.setProperty("mail.imaps.writetimeout","25000");
        p.setProperty("mail.smtp.auth","true");
        p.setProperty("mail.smtp.ssl.checkserveridentity","true");
        p.setProperty("mail.smtp.connectiontimeout","15000");
        p.setProperty("mail.smtp.timeout","25000");
        p.setProperty("mail.smtp.writetimeout","25000");
        p.setProperty("mail.smtp.ssl.enable",Boolean.toString(a.smtpPort==465));
        p.setProperty("mail.smtp.starttls.enable",Boolean.toString(a.smtpPort==587));
        p.setProperty("mail.smtp.starttls.required",Boolean.toString(a.smtpPort==587));
        return Session.getInstance(p);
    }
    static Store connect(Account a) throws Exception {
        Store s=session(a).getStore("imaps"); try {s.connect(a.imap,993,a.email,a.password);return s;}catch(Exception e){try{s.close();}catch(Exception ignored){}throw e;}
    }
    static void verify(Account a) throws Exception {
        Store s=connect(a); try { s.getFolder("INBOX").exists(); } finally {s.close();}
        Transport t=session(a).getTransport("smtp");try{t.connect(a.smtp,a.smtpPort,a.email,a.password);}finally{t.close();}
    }
    static String folder(Store store,String category) throws Exception {
        if(category.equals("Inbox")||category.equals("Starred")) return "INBOX";
        String wanted=category.equals("Trash")?"\\Trash":category.equals("Archive")?"\\Archive":category.equals("Sent")?"\\Sent":"\\Drafts";
        for(Folder f:store.getDefaultFolder().list("*")) if(f instanceof IMAPFolder) {
            for(String attr:((IMAPFolder)f).getAttributes()) if(attr.equalsIgnoreCase(wanted))return f.getFullName();
        }
        for(String n: new String[]{category,category.equals("Sent")?"Sent Items":category.equals("Trash")?"Deleted Items":category}) if(store.getFolder(n).exists())return n;
        throw new MessagingException(category+" folder was not advertised by this account");
    }
    static final class FolderPage {
        final List<Item> items;
        // Keep only the unread remainder so changes to loaded rows are counted once.
        // A negative remainder means that the server total was unavailable.
        final int olderUnread;
        FolderPage(List<Item> items,int serverUnread,boolean hasOlder){
            this.items=items;
            int loadedUnread=0;
            for(Item m:items)if(!m.read)loadedUnread++;
            olderUnread=!hasOlder?0:serverUnread<loadedUnread?-1:serverUnread-loadedUnread;
        }
    }
    static FolderPage list(Account a,String category) throws Exception {
        Store s=connect(a); IMAPFolder f=null;
        try{
            f=(IMAPFolder)s.getFolder(folder(s,category));
            int serverUnread=-1;
            if(!category.equals("Starred")){
                // Request IMAP STATUS before opening the folder. No older bodies are needed.
                try{serverUnread=f.getUnreadMessageCount();}catch(MessagingException ignored){}
            }
            f.open(Folder.READ_ONLY);
            int n=f.getMessageCount(); List<Item> out=new ArrayList<>();
            if(n==0)return new FolderPage(out,0,false);
            Message[] ms=f.getMessages(Math.max(1,n-59),n);
            FetchProfile fp=new FetchProfile();fp.add(FetchProfile.Item.ENVELOPE);fp.add(FetchProfile.Item.FLAGS);fp.add(UIDFolder.FetchProfileItem.UID);f.fetch(ms,fp);
            for(Message m:ms){
                Item x=new Item();x.account=a;x.folder=f.getFullName();x.uid=f.getUID(m);x.validity=f.getUIDValidity();x.read=m.isSet(Flags.Flag.SEEN);x.starred=m.isSet(Flags.Flag.FLAGGED);
                if(category.equals("Starred")&&!x.starred)continue;
                x.importanceKey=importanceKey(x,m);
                Address[] from=m.getFrom();Address[] addresses=category.equals("Sent")?m.getRecipients(Message.RecipientType.TO):from;
                InternetAddress sender=addresses!=null&&addresses.length>0&&addresses[0] instanceof InternetAddress?(InternetAddress)addresses[0]:null;
                x.address=sender==null?"":sender.getAddress();x.sender=sender==null?"Unknown sender":sender.getPersonal()==null?x.address:sender.getPersonal();
                x.subject=m.getSubject()==null?"(No subject)":m.getSubject();Date d=m.getSentDate();x.date=d==null?0:d.getTime();out.add(x);
            }
            return new FolderPage(out,serverUnread,!category.equals("Starred")&&n>ms.length);
        }finally{if(f!=null&&f.isOpen())f.close(false);s.close();}
    }
    interface Operation<T>{T apply(IMAPFolder f,Message m)throws Exception;}
    static <T>T with(Item x,Operation<T> op)throws Exception{
        Store s=connect(x.account); IMAPFolder f=null;
        try{f=(IMAPFolder)s.getFolder(x.folder);f.open(Folder.READ_WRITE);
            if(f.getUIDValidity()!=x.validity)throw new MessagingException("Folder changed. Refresh before continuing.");
            Message m=f.getMessageByUID(x.uid);if(m==null)throw new MessagingException("Message no longer available. Refresh inbox.");
            return op.apply(f,m);
        }finally{if(f!=null&&f.isOpen())f.close(false);s.close();}
    }
    static String body(Item x)throws Exception{return with(x,(f,m)->{String b=text(m,0);m.setFlag(Flags.Flag.SEEN,true);return b.isEmpty()?"No readable text in this message.":b;});}
    static String text(Part part,int depth)throws Exception{
        if(depth>12||Part.ATTACHMENT.equalsIgnoreCase(part.getDisposition())||part.getFileName()!=null)return "";
        if(part.isMimeType("text/plain"))return limit(String.valueOf(part.getContent()));
        if(part.isMimeType("text/html"))return limit(Html.fromHtml(String.valueOf(part.getContent()),Html.FROM_HTML_MODE_LEGACY).toString());
        if(part.isMimeType("multipart/*")){
            Multipart mp=(Multipart)part.getContent();StringBuilder b=new StringBuilder();
            if(part.isMimeType("multipart/alternative")){
                for(int i=0;i<mp.getCount();i++)if(mp.getBodyPart(i).isMimeType("text/plain"))return text(mp.getBodyPart(i),depth+1);
                for(int i=0;i<mp.getCount();i++){String t=text(mp.getBodyPart(i),depth+1);if(!t.isEmpty())return t;}
            }else for(int i=0;i<mp.getCount()&&b.length()<250000;i++){String t=text(mp.getBodyPart(i),depth+1);if(!t.isEmpty())b.append(t).append("\n");}
            return limit(b.toString());
        }return "";
    }
    static String limit(String s){return s.length()>250000?s.substring(0,250000)+"\n[Message truncated]":s;}
    static void flag(Item x,Flags.Flag flag,boolean value)throws Exception{with(x,(f,m)->{m.setFlag(flag,value);return null;});}
    static void move(Item x,String category)throws Exception{with(x,(f,m)->{
        Folder dest=f.getStore().getFolder(folder(f.getStore(),category));
        if(dest.getFullName().equals(f.getFullName()))return null;
        // UID MOVE avoids expunging unrelated messages. Refuse servers without MOVE.
        f.moveMessages(new Message[]{m},dest);return null;
    });}
    static boolean send(Account a,String to,String subject,String text)throws Exception{
        Session s=session(a); MimeMessage m=new MimeMessage(s);m.setFrom(new InternetAddress(a.email));m.setRecipients(Message.RecipientType.TO,InternetAddress.parse(to,true));m.setSubject(subject,"UTF-8");m.setText(text,"UTF-8");m.setSentDate(new Date());m.saveChanges();
        Transport t=s.getTransport("smtp");try{t.connect(a.smtp,a.smtpPort,a.email,a.password);t.sendMessage(m,m.getAllRecipients());}finally{try{t.close();}catch(Exception ignored){}}
        // Delivery was accepted; a Sent copy failure must not prompt a duplicate send.
        try{Store store=connect(a);try{Folder f=store.getFolder(folder(store,"Sent"));f.appendMessages(new Message[]{m});}finally{store.close();}return true;}catch(Exception e){return false;}
    }
}
