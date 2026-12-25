package uk.co.mymail.android;

import org.junit.Test;
import static org.junit.Assert.*;
import java.io.IOException;
import java.util.*;

public class PreloadTest {
    private MailService.Item item(String id,long uid,long date,int size){
        MailService.Item m=new MailService.Item();
        m.account=new Account(id,"mail@example.org","fixture","imap.example.org","smtp.example.org",587);
        m.folder="INBOX";m.validity=3;m.uid=uid;m.size=size;m.date=date;
        return m;
    }
    @Test public void boundedPlanPrioritisesTheTopWithoutChangingSeen(){
        MailService.Item older=item("a",10,10,100),latest=item("a",11,20,100),priority=item("a",12,5,100);
        priority.important=true;latest.read=true;
        List<MailService.Item> all=Arrays.asList(older,latest,priority,item("a",13,30,-1),
                item("a",14,40,MailBody.MB+1),item("a",-1,50,1));
        assertEquals(Arrays.asList(priority,latest),MailPreloader.plan(all,60,250));
        assertEquals(Collections.singletonList(priority),MailPreloader.plan(all,1,MailBody.MB));
        assertTrue(MailPreloader.plan(all,2,99).isEmpty());
        assertFalse(priority.read);assertTrue(latest.read);assertFalse(older.read);
        assertEquals("true",MailService.session(priority.account).getProperty("mail.imaps.peek"));
    }
    @Test public void identityIncludesMailboxAndUidValidity(){
        String key=MessageCache.identity(item("a",55,10,25));
        MailService.Item reload=item("a",55,11,35);
        assertEquals(key,MessageCache.identity(reload));
        assertNotEquals(key,MessageCache.identity(item("b",55,10,25)));
        assertNotEquals(key,MessageCache.identity(item("a",56,10,25)));
        reload.validity++;
        assertNotEquals(key,MessageCache.identity(reload));
        reload.validity--;reload.folder="Archive";
        assertNotEquals(key,MessageCache.identity(reload));
    }
    @Test public void cachePreservesLargeHtmlAndInlinePhotosWithoutFetchingLinks()throws Exception{
        MailBody body=new MailBody();
        body.html="<p>Héllo</p>"+String.join("",Collections.nCopies(9000,"test mail "));
        body.quote="Hello";body.hasRemote=true;
        String first=MailBody.ORIGIN+"image/0",second=MailBody.ORIGIN+"image/1";
        body.images.put(first,new MailBody.Image(null,new byte[]{9,8,7}));
        body.images.put(second,new MailBody.Image("https://example.org/picture.png",null));
        byte[] bytes=MessageCache.encode(body);
        MailBody copy=MessageCache.decode(bytes);
        assertEquals(body.html,copy.html);
        assertEquals(body.quote,copy.quote);
        assertFalse(copy.plain);assertTrue(copy.hasRemote);
        assertArrayEquals(body.images.get(first).data,copy.images.get(first).data);
        assertEquals(body.images.get(second).remote,copy.images.get(second).remote);
        assertNull(copy.images.get(second).data);
        assertThrows(IOException.class,()->MessageCache.decode(Arrays.copyOf(bytes,bytes.length-1)));
    }
}
