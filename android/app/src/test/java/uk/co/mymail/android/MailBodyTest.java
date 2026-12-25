package uk.co.mymail.android;

import java.io.*;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.util.Properties;
import javax.mail.Session;
import javax.mail.internet.*;
import org.junit.Test;
import static org.junit.Assert.*;

public class MailBodyTest {
    private static final Session SESSION=Session.getInstance(new Properties());
    private MimeMessage message(String content)throws Exception{
        String wire=("MIME-Version: 1.0\nContent-Type: "+content).replace("\n","\r\n");
        return new MimeMessage(SESSION,new ByteArrayInputStream(wire.getBytes(StandardCharsets.UTF_8)));
    }
    @Test public void plainTextEscapedAndOutgoingMultipart()throws Exception{
        String text="<b>R&D</b>\nLine 2";
        MailBody plain=MailBody.read(message("text/plain; charset=UTF-8\n\n"+text));
        assertTrue(plain.plain);assertTrue(plain.html.contains("&lt;b&gt;R&amp;D&lt;/b&gt;<br>Line 2"));
        MimeMultipart sent=MailBody.outgoing(text);
        MimeMessage wire=new MimeMessage(SESSION);wire.setContent(sent);wire.saveChanges();
        ByteArrayOutputStream out=new ByteArrayOutputStream();wire.writeTo(out);
        MimeMessage decoded=new MimeMessage(SESSION,new ByteArrayInputStream(out.toByteArray()));
        assertTrue(decoded.isMimeType("multipart/alternative"));
        MimeMultipart parts=(MimeMultipart)decoded.getContent();
        assertTrue(parts.getBodyPart(0).isMimeType("text/plain"));
        assertTrue(parts.getBodyPart(1).isMimeType("text/html"));
        MailBody received=MailBody.read(decoded);
        assertTrue(received.html.contains("&lt;b&gt;R&amp;D&lt;/b&gt;"));
        assertFalse(received.html.contains("<b>R"));
    }
    @Test public void alternativesWithRelatedImage()throws Exception{
        MailBody result=MailBody.read(message("multipart/alternative; boundary=A\n\n"
            +"--A\nContent-Type: text/plain\n\nPlain copy\n--A\nContent-Type: multipart/related; boundary=B\n\n"
            +"--B\nContent-Type: text/html; charset=UTF-8\n\n<h1>HTML copy</h1><img src='cid:logo%40example'>\n"
            +"--B\nContent-Type: image/png; name=logo.png\nContent-ID: <logo@example>\n"
            +"Content-Disposition: inline; filename=logo.png\nContent-Transfer-Encoding: base64\n\nAQID\n--B--\n--A--\n"));
        assertTrue(result.html.contains("<h1>HTML copy</h1>"));
        assertFalse(result.html.contains("Plain copy"));assertEquals("Plain copy",result.quote.trim());
        assertTrue(result.html.contains(MailBody.ORIGIN+"image/0"));
        assertArrayEquals(new byte[]{1,2,3},result.images.get(MailBody.ORIGIN+"image/0").data);
        assertFalse(result.hasRemote);assertEquals(1,result.images.size());
    }
    @Test public void remoteImagesAndMarkup()throws Exception{
        MailBody body=MailBody.read(message("text/html\n\n<p style='color:red;position:fixed;background:url(bad)'>Text</p>"
            +"<script>bad()</script><iframe src='https://example.org'></iframe><form action='x'><input></form>"
            +"<img src='https://example.com/logo.png' onerror='bad()'><img src='cid:missing' alt='Missing'>"
            +"<a href='javascript:bad()'>Bad</a><a href='https://example.com/page'>Visit</a>"));
        assertTrue(body.hasRemote);assertTrue(body.html.contains("color:red"));
        assertTrue(body.html.contains("Missing"));assertTrue(body.html.contains("https://example.com/page"));
        for(String blocked:new String[]{"fixed","bad()","script","iframe","onerror","url(","<form","<input","logo.png"})
            assertFalse(blocked,body.html.contains(blocked));
        assertEquals("https://example.com/logo.png",body.images.get(MailBody.ORIGIN+"image/0").remote);
    }
    @Test public void dataImageAndBlockedLocalReference()throws Exception{
        MailBody body=MailBody.read(message("text/html\n\n<img src='data:image/png;base64,AQID'>"
            +"<img src='file:///pictures/private'><img src='content://private'>"));
        assertFalse(body.hasRemote);assertEquals(1,body.images.size());assertFalse(body.html.contains("private"));
        assertArrayEquals(new byte[]{1,2,3},body.images.values().iterator().next().data);
    }
    @Test public void boundedDownloadsAndPublicHttpsOnly()throws Exception{
        assertFalse(RemotePictures.isPublic(InetAddress.getByName("127.0.0.1")));
        assertFalse(RemotePictures.isPublic(InetAddress.getByName("192.168.1.2")));
        assertFalse(RemotePictures.isPublic(InetAddress.getByName("::1")));
        assertTrue(RemotePictures.allowed(okhttp3.HttpUrl.parse("https://example.com/photo.jpg")));
        assertFalse(RemotePictures.allowed(okhttp3.HttpUrl.parse("http://example.com/photo.jpg")));
        assertFalse(RemotePictures.allowed(okhttp3.HttpUrl.parse("https://127.0.0.1/p.png")));
        assertFalse(MailBody.webLink("intent://example"));
        try{MailBody.readImage(new ByteArrayInputStream(new byte[12]),10);fail("size limit");}
        catch(IOException expected){assertTrue(expected.getMessage().contains("large"));}
    }
}
