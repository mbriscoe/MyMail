package uk.co.mymail.android;

import java.io.*;
import java.security.MessageDigest;
import java.util.zip.*;
import okhttp3.HttpUrl;
import org.json.*;
import org.junit.Test;
import static org.junit.Assert.*;

public class GitHubBuildsTest {
    private static JSONObject run(String branch,String result)throws Exception{
        return new JSONObject().put("head_repository",new JSONObject().put("full_name","mbriscoe/MyMail"))
            .put("path",".github/workflows/android.yml").put("head_branch",branch).put("event","push")
            .put("id",51859446476L).put("head_sha","sample").put("conclusion",result);
    }
    @Test public void useOnlySuccessfulPreview()throws Exception{
        JSONObject good=run("android-preview","success");
        JSONArray runs=new JSONArray().put(run("main","success")).put(run("android-preview","failure"))
            .put(run("android-preview","success").put("event","pull_request")).put(good);
        assertSame(good,GitHubBuilds.selectRun(runs));
        JSONObject apk=new JSONObject().put("name","MyMail-debug").put("size_in_bytes",2043981)
            .put("expired",false).put("id",17876024714L)
            .put("digest","sha256:7fb3e05935a192a66f4e5043f692e3d060a9ef86dbbb05a2e391a338467a6f8e")
            .put("workflow_run",good);
        JSONArray files=new JSONArray().put(new JSONObject().put("name","MyMail-lint-report")).put(apk);
        assertEquals(17876024714L,GitHubBuilds.selectArtifact(files,good).id);
        apk.put("expired",true);
        assertThrows(GitHubBuilds.Problem.class,()->GitHubBuilds.selectArtifact(files,good));
    }
    private byte[] zip(String... entries)throws Exception{
        ByteArrayOutputStream buf=new ByteArrayOutputStream();
        try(ZipOutputStream zip=new ZipOutputStream(buf)){
            for(String name:entries){
                zip.putNextEntry(new ZipEntry(name));zip.write(new byte[]{1,2,3});zip.closeEntry();
            }
        }
        return buf.toByteArray();
    }
    private static String digest(byte[] data)throws Exception{
        return GitHubBuilds.hex(MessageDigest.getInstance("SHA-256").digest(data));
    }
    @Test public void verifyArchive()throws Exception{
        File file=File.createTempFile("candidate",".apk");
        byte[] valid=zip("app-debug.apk");
        try{
            GitHubBuilds.unpack(new ByteArrayInputStream(valid),digest(valid),file);
            assertEquals(3,file.length());
            assertThrows(IOException.class,()->GitHubBuilds.unpack(new ByteArrayInputStream(valid,0,9),digest(valid),file));
            assertFalse(file.exists());
            for(byte[] invalid:new byte[][]{zip("different.apk"),zip("app-debug.apk","extra.file")}){
                assertThrows(IOException.class,()->GitHubBuilds.unpack(new ByteArrayInputStream(invalid),digest(invalid),file));
                assertFalse(file.exists());
            }
        }finally{file.delete();}
    }
    @Test public void onlyHttpsArtifactHosts(){
        assertTrue(GitHubBuilds.isDownload(HttpUrl.parse("https://build.blob.core.windows.net/app")));
        assertFalse(GitHubBuilds.isDownload(HttpUrl.parse("http://build.blob.core.windows.net/app")));
        assertFalse(GitHubBuilds.isDownload(HttpUrl.parse("https://example.org/app")));
    }
}
