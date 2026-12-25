package uk.co.mymail.android;

import java.io.*;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Pattern;
import javax.mail.*;
import javax.mail.internet.*;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.nodes.TextNode;
import org.jsoup.safety.Cleaner;
import org.jsoup.safety.Safelist;

/** A detached message. No live IMAP handles or sender-supplied image URLs reach the view. */
final class MailBody {
    static final String ORIGIN="https://message.invalid/";
    static final String DOCUMENT=ORIGIN+"message.html";
    static boolean isDocument(boolean main,String method,String path){
        return main&&"GET".equals(method)&&DOCUMENT.equals(path);
    }
    static final int MB=1024*1024, MAX_IMAGE=6*MB, MAX_IMAGES=64;
    static final class Image {
        final String remote;
        final byte[] data;
        Image(String remote,byte[] data){this.remote=remote;this.data=data;}
    }
    final Map<String,Image> images=new LinkedHashMap<>();
    private final Map<String,Image> embedded=new LinkedHashMap<>();
    private final Map<String,String> paths=new HashMap<>();
    private final Set<Image> photos=new LinkedHashSet<>();
    private int remaining=12*MB,parts=0,textLeft=2*MB;
    String html="",quote="";
    boolean hasRemote=false,plain=false;

    long cacheBytes(){
        long size=2L*(html.length()+quote.length());
        for(Image image:images.values())if(image.data!=null)size+=image.data.length;
        return size;
    }
    static MimeMultipart outgoing(String text)throws MessagingException{
        MimeMultipart alternatives=new MimeMultipart("alternative");
        MimeBodyPart original=new MimeBodyPart();
        original.setText(text,"UTF-8");
        alternatives.addBodyPart(original);
        MimeBodyPart formatted=new MimeBodyPart();
        formatted.setText("<!doctype html><html><head><meta charset='utf-8'></head><body>"
            +plainHtml(text)+"</body></html>","UTF-8","html");
        alternatives.addBodyPart(formatted);
        return alternatives;
    }
    static String escape(String s){
        return s.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;").replace("\"","&quot;");
    }
    private static String plainHtml(String text){
        return "<div style=\"white-space:pre-wrap;overflow-wrap:anywhere\">"
            +escape(text.replace("\r\n","\n").replace('\r','\n')).replace("\n","<br>")+"</div>";
    }
    private static final class Text {
        String rich="",plain="";
        void add(Text other,boolean alternatives){
            if(!other.rich.isEmpty())rich=alternatives||rich.isEmpty()?other.rich:rich+"<br>"+other.rich;
            if(!other.plain.isEmpty())plain=alternatives||plain.isEmpty()?other.plain:plain+"\n"+other.plain;
        }
    }
    static MailBody read(Part part)throws Exception{
        MailBody body=new MailBody();
        Text text=body.collect(part,0);
        if(!text.rich.trim().isEmpty())body.render(text.rich);
        if(body.html.isEmpty()){
            body.plain=true;
            body.quote=text.plain;
            body.html=plainHtml(text.plain);
        }else if(!text.plain.trim().isEmpty())body.quote=text.plain;
        StringBuilder extra=new StringBuilder();
        for(Image photo:body.photos){
            if(body.images.containsValue(photo))continue;
            String url=body.register(photo);
            if(url!=null)extra.append("<p><img alt=\"Attached image\" src=\"").append(url).append("\"></p>");
        }
        if(body.quote.trim().isEmpty()&&body.images.isEmpty()){
            body.quote="No readable text in this message.";
            body.html=plainHtml(body.quote);
        }
        body.html+=extra.toString();
        body.embedded.clear();body.photos.clear();body.paths.clear();
        return body;
    }
    private Text collect(Part p,int depth)throws Exception{
        Text result=new Text();
        if(depth>12||++parts>240)return result;
        if(p.isMimeType("image/*")){
            try{embed(p);}catch(IOException|MessagingException ignored){/* omit just this image */}
            return result;
        }
        if(Part.ATTACHMENT.equalsIgnoreCase(p.getDisposition()))return result;
        if(p.isMimeType("multipart/*")){
            Multipart group=(Multipart)p.getContent();
            boolean alternatives=p.isMimeType("multipart/alternative");
            for(int i=0;i<group.getCount()&&parts<240;i++){
                try{result.add(collect(group.getBodyPart(i),depth+1),alternatives);}
                catch(IOException|MessagingException ex){if(!alternatives)throw ex;}
            }
        }else if(textLeft>0&&(p.isMimeType("text/plain")||p.isMimeType("text/html"))){
            if(p.getFileName()!=null&&!Part.INLINE.equalsIgnoreCase(p.getDisposition()))return result;
            String text=readText(p);
            if(!text.trim().isEmpty()){
                if(p.isMimeType("text/html"))result.rich=text;
                else result.plain=text;
            }
        }
        return result;
    }
    private String readText(Part p)throws Exception{
        Charset cs=StandardCharsets.UTF_8;
        try{
            String name=new ContentType(p.getContentType()).getParameter("charset");
            if(name!=null)cs=Charset.forName(MimeUtility.javaCharset(name));
        }catch(IllegalArgumentException|ParseException ignored){}
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        boolean truncated;
        try(InputStream in=p.getInputStream()){
            byte[] buffer=new byte[8192];
            while(textLeft>0){
                int n=in.read(buffer,0,Math.min(buffer.length,textLeft));
                if(n<0)break;
                out.write(buffer,0,n);textLeft-=n;
            }
            truncated=textLeft==0&&in.read()!=-1;
        }
        return new String(out.toByteArray(),cs)+(truncated?"\n[Message truncated]":"");
    }
    static byte[] readImage(InputStream in,int limit)throws IOException{
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] buffer=new byte[8192];
        int n;
        while((n=in.read(buffer))!=-1){
            if(n>limit-out.size())throw new IOException("Image too large");
            out.write(buffer,0,n);
        }
        return out.toByteArray();
    }
    private static String header(Part p,String key)throws MessagingException{
        String[] values=p.getHeader(key);
        return values==null||values.length==0?"":values[0].trim();
    }
    private static String cid(String value){
        return value.replace("<","").replace(">","").trim().toLowerCase(Locale.ROOT);
    }
    private void embed(Part p)throws IOException,MessagingException{
        if(remaining<=0||photos.size()>=MAX_IMAGES)return;
        String type=p.getContentType().split(";",2)[0].trim().toLowerCase(Locale.ROOT);
        if(!type.matches("image/(jpeg|jpg|png|gif|webp|bmp|avif)"))return;
        String id=cid(header(p,"Content-ID")),location=header(p,"Content-Location");
        try(InputStream in=p.getInputStream()){
            byte[] bytes=readImage(in,Math.min(remaining,MAX_IMAGE));
            if(bytes.length==0)return;
            remaining-=bytes.length;
            Image image=new Image(null,bytes);
            if(!id.isEmpty())embedded.put("cid:"+id,image);
            if(!location.isEmpty())embedded.put(location,image);
            photos.add(image);
        }
    }
    private String register(Image image){
        if(images.size()>=MAX_IMAGES)return null;
        String url=ORIGIN+"image/"+images.size();
        images.put(url,image);return url;
    }
    private String imagePath(String src){
        if(src.isEmpty()||images.size()>=MAX_IMAGES)return null;
        if(paths.containsKey(src))return paths.get(src);
        Image image=embedded.get(src);
        try{
            if(image==null&&src.regionMatches(true,0,"cid:",0,4)){
                String id=URLDecoder.decode(src.substring(4).replace("+","%2B"),"UTF-8");
                image=embedded.get("cid:"+cid(id));
            }else if(image==null&&src.regionMatches(true,0,"data:image/",0,11)){
                int comma=src.indexOf(',');
                if(comma<0||comma>80||!src.substring(0,comma).toLowerCase(Locale.ROOT)
                        .matches("data:image/(jpeg|jpg|png|gif|webp|bmp|avif);base64"))return null;
                byte[] bytes=Base64.getMimeDecoder().decode(src.substring(comma+1));
                if(bytes.length>remaining||bytes.length>MAX_IMAGE)return null;
                remaining-=bytes.length;image=new Image(null,bytes);
            }else if(image==null){
                String url=src.startsWith("//")?"https:"+src:src;
                if(url.regionMatches(true,0,"http://",0,7))url="https://"+url.substring(7);
                if(!webLink(url)||!url.regionMatches(true,0,"https://",0,8))return null;
                image=new Image(url,null);hasRemote=true;
            }
        }catch(IllegalArgumentException|UnsupportedEncodingException ignored){return null;}
        if(image==null)return null;
        String url=register(image);paths.put(src,url);return url;
    }
    static boolean webLink(String url){
        if(url.length()>8192)return false;
        try{
            URI uri=URI.create(url);
            return ("https".equalsIgnoreCase(uri.getScheme())||"http".equalsIgnoreCase(uri.getScheme()))
                &&uri.getHost()!=null&&uri.getRawUserInfo()==null;
        }catch(IllegalArgumentException invalid){return false;}
    }

    private static final Pattern PROPERTY=Pattern.compile(
        "color|background-color|font-(size|weight|style|family)|text-(align|decoration|transform)|line-height|"
        +"white-space|vertical-align|border(-collapse|-radius|-color|-style|-width)?|"
        +"(margin|padding)(-(left|right|top|bottom))?|width|max-width|letter-spacing");
    private static final Pattern VALUE=Pattern.compile("[a-zA-Z0-9#.,% ' \"-]{1,160}|rgba?\\([0-9.,% ]{3,48}\\)");
    private static String css(String input){
        StringBuilder allowed=new StringBuilder();
        for(String declaration:input.split(";")){
            int sep=declaration.indexOf(':');
            if(sep<=0)continue;
            String property=declaration.substring(0,sep).trim().toLowerCase(Locale.ROOT);
            String value=declaration.substring(sep+1).trim();
            if(PROPERTY.matcher(property).matches()&&VALUE.matcher(value).matches())
                allowed.append(property).append(':').append(value).append(';');
        }
        return allowed.toString();
    }
    private void render(String markup){
        Safelist safe=new Safelist()
            .addTags("a","abbr","address","b","big","blockquote","br","caption","center","code","del","div",
                "em","figure","figcaption","font","h1","h2","h3","h4","h5","h6","hr","i","img","ins","li",
                "ol","p","pre","s","small","span","strong","sub","sup","table","tbody","td","tfoot","th",
                "thead","tr","u","ul","section","article","header","footer")
            .addAttributes(":all","dir","lang","align","valign","style","title","width","bgcolor")
            .addAttributes("a","href").addAttributes("img","src","alt","height")
            .addAttributes("font","color","face","size").addAttributes("table","border","cellpadding","cellspacing")
            .addAttributes("td","colspan","rowspan").addAttributes("th","colspan","rowspan");
        Document parsed=Jsoup.parse(markup);
        parsed.select("script,style,iframe,object,embed,svg,math,template,noscript").remove();
        for(Element img:parsed.select("img[data-src]"))
            if(img.attr("src").isEmpty())img.attr("src",img.attr("data-src"));
        Document cleaned=new Cleaner(safe).clean(parsed);
        cleaned.outputSettings().prettyPrint(false);
        Element root=cleaned.body();
        for(Element el:root.select("[style]"))el.attr("style",css(el.attr("style")));
        for(Element a:root.select("a[href]")){
            String url=a.attr("href").trim();
            if(webLink(url))a.attr("href",url);else a.removeAttr("href");
        }
        for(Element img:root.select("img")){
            String path=imagePath(img.attr("src").trim());
            if(path==null)img.replaceWith(new TextNode(img.attr("alt")));
            else img.attr("src",path);
        }
        if(!root.hasText()&&images.isEmpty())return;
        html=root.html();
        for(Element a:root.select("a[href]"))if(!a.text().equals(a.attr("href")))a.appendText(" ("+a.attr("href")+")");
        for(Element el:root.select("p,div,li,tr,h1,h2,h3,h4,h5,h6"))el.appendChild(new TextNode("\n"));
        quote=root.wholeText().trim().replaceAll("\\n{3,}","\n\n");
    }
}
