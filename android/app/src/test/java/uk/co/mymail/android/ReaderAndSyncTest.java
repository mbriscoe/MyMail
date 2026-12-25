package uk.co.mymail.android;

import org.junit.Test;
import static org.junit.Assert.*;

public class ReaderAndSyncTest {
    @Test public void onlyLocalEmailIsServedAsDocument(){
        assertTrue(MailBody.isDocument(true,"GET",MailBody.DOCUMENT));
        assertFalse(MailBody.isDocument(false,"GET",MailBody.DOCUMENT));
        assertFalse(MailBody.isDocument(true,"POST",MailBody.DOCUMENT));
        assertFalse(MailBody.isDocument(true,"GET",MailBody.ORIGIN+"image/0"));
        assertFalse(MailBody.isDocument(true,"GET","https://example.com/message.html"));
        assertFalse(MailBody.isDocument(true,"GET","data:text/html;charset=utf-8;base64,"));
    }
    @Test public void prepareReadableEmailWithEscapedSubject(){
        MailService.Item item=new MailService.Item();
        item.subject="<Hello> & welcome";item.sender="Sender";item.address="sender@example.org";
        item.account=new Account("me@example.org","fixture","imap.example.org","smtp.example.org",587);
        MailBody body=new MailBody();body.html="<p>Hello from the reader</p>";
        String page=MailReader.document(item,body,false);
        assertTrue(page.contains("&lt;Hello&gt; &amp; welcome"));
        assertTrue(page.contains(body.html));
        assertTrue(page.contains("default-src 'none'"));
        assertFalse(page.contains("data:text/html"));
    }
    @Test public void oldResponseCannotOverrideNewerTap(){
        PendingFlag changes=new PendingFlag();
        changes.begin(false,true);changes.begin(true,false);
        assertFalse(changes.finish(true,true));
        assertTrue(changes.finish(false,false));
    }
    @Test public void twoFailuresRestoreOriginalValue(){
        PendingFlag changes=new PendingFlag();
        changes.begin(true,false);changes.begin(false,true);
        assertTrue(changes.finish(false,false));
        assertTrue(changes.finish(true,false));
        changes.begin(true,false);
        assertFalse(changes.finish(false,true));
    }
}
