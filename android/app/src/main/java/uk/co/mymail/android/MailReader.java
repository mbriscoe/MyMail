package uk.co.mymail.android;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.view.ViewGroup;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.util.*;

/** Only the HTML prepared by MailBody and our own numbered image resources are rendered. */
final class MailReader extends WebViewClient {
    static final class Picture {
        final byte[] data;
        final String type;
        Picture(byte[] data,String type){this.data=data;this.type=type;}
        static Picture checked(byte[] data){
            if(data==null||data.length==0)return null;
            BitmapFactory.Options info=new BitmapFactory.Options();
            info.inJustDecodeBounds=true;
            BitmapFactory.decodeByteArray(data,0,data.length,info);
            if(info.outWidth<1||info.outHeight<1||(long)info.outWidth*info.outHeight>24000000
                    ||info.outMimeType==null||!info.outMimeType.matches("image/(jpeg|png|gif|webp|bmp|avif)"))return null;
            return new Picture(data,info.outMimeType);
        }
    }
    private final MainActivity activity;
    private final MailBody message;
    private final MailService.Item item;
    private final byte[] page;
    private final RemotePictures client;
    private final Map<String,Picture> loaded=Collections.synchronizedMap(new HashMap<>());
    final WebView view;
    private volatile boolean disposed;

    MailReader(MainActivity activity,MailService.Item item,MailBody message,boolean remote,boolean dark){
        this.activity=activity;this.message=message;this.item=item;
        page=document(item,message,dark).getBytes(java.nio.charset.StandardCharsets.UTF_8);
        client=remote&&message.hasRemote?new RemotePictures():null;
        view=new WebView(activity);
        WebSettings prefs=view.getSettings();
        prefs.setJavaScriptEnabled(false);
        prefs.setAllowFileAccess(false);
        prefs.setAllowContentAccess(false);
        prefs.setDomStorageEnabled(false);
        prefs.setCacheMode(WebSettings.LOAD_NO_CACHE);
        prefs.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        prefs.setSupportMultipleWindows(false);
        prefs.setBuiltInZoomControls(true);
        prefs.setDisplayZoomControls(false);
        prefs.setUseWideViewPort(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(view,false);
        view.setWebViewClient(this);
        view.setDownloadListener((url,agent,disposition,mime,length)->{});
        view.setOnLongClickListener(v->{
            WebView.HitTestResult hit=view.getHitTestResult();
            if(hit==null)return false;
            if(hit.getType()==WebView.HitTestResult.IMAGE_TYPE){
                save(hit.getExtra());return true;
            }
            if(hit.getType()==WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE){
                Handler handler=new Handler(Looper.getMainLooper(),result->{
                    if(!disposed)save(result.getData().getString("src"));
                    return true;
                });
                view.requestFocusNodeHref(Message.obtain(handler,1));return true;
            }
            return false;
        });
        view.loadUrl(MailBody.DOCUMENT);
    }
    static String document(MailService.Item m,MailBody body,boolean dark){
        String paper=dark?"#121c29":"#fff",ink=dark?"#e8eef7":"#202e42",muted=dark?"#b0c1d8":"#566477";
        String header="<div id='details'><h1>"+MailBody.escape(m.subject)+"</h1><b>"+MailBody.escape(m.sender)
            +"</b><div>"+MailBody.escape(m.address)+"<br>"+MailBody.escape(m.account.email)+"</div></div>";
        return "<!doctype html><html><head><meta charset='utf-8'>"
            +"<meta http-equiv='Content-Security-Policy' content=\"default-src 'none'; img-src https://message.invalid; "
            +"style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-src 'none'\">"
            +"<meta name='viewport' content='width=device-width, initial-scale=1'>"
            +"<meta name='referrer' content='no-referrer'><style>"
            +"body{margin:0;font:16px/1.45 sans-serif;overflow-wrap:anywhere;background:"+paper+";color:"+ink+"}"
            +"#details{padding:16px;border-bottom:1px solid #8496ad55}#details h1{font-size:21px;line-height:1.25;margin:0 0 10px}"
            +"#details div{font-size:13px;color:"+muted+"}#letter{padding:14px 12px 28px;overflow:auto;"
            +(body.plain?"":"background:white;color:#202634;")+"}"
            +"#letter *{box-sizing:border-box;max-width:100%!important}table{border-spacing:0}pre{white-space:pre-wrap}"
            +"img{max-width:100%!important;height:auto!important;vertical-align:middle}blockquote{margin:8px 0;padding-left:10px;border-left:3px solid #8da5c2}"
            +"a{color:#2260af}</style></head><body>"+header+"<main id='letter'>"+body.html+"</main></body></html>";
    }
    private void save(String source){
        Picture picture=loaded.get(source);
        if(picture==null){Toast.makeText(activity,"Image unavailable or still loading",Toast.LENGTH_SHORT).show();return;}
        new AlertDialog.Builder(activity).setTitle("Save image?").setNegativeButton("Cancel",null)
            .setPositiveButton("Save image",(dialog,index)->activity.savePicture(picture)).show();
    }
    private static WebResourceResponse blocked(){
        return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",Collections.emptyMap(),
            new ByteArrayInputStream(new byte[0]));
    }
    @Override public WebResourceResponse shouldInterceptRequest(WebView web,WebResourceRequest request){
        if(disposed||!"GET".equals(request.getMethod()))return blocked();
        String path=request.getUrl().toString();
        // Serve exactly one in-memory top-level document. Never delegate to the network.
        if(MailBody.isDocument(request.isForMainFrame(),request.getMethod(),path)){
            return new WebResourceResponse("text/html","UTF-8",200,"OK",
                Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream(page));
        }
        if(request.isForMainFrame())return blocked();
        MailBody.Image source=message.images.get(path);
        if(source==null)return blocked();
        Picture picture=loaded.get(path);
        if(picture==null){
            try{
                if(source.remote!=null&&client==null)return blocked();
                picture=Picture.checked(source.remote==null?source.data:client.fetch(source.remote));
                if(picture==null||disposed)return blocked();
                loaded.put(path,picture);
            }catch(IOException|RuntimeException ex){return blocked();}
        }
        Map<String,String> headers=new HashMap<>();
        headers.put("Cache-Control","no-store");headers.put("X-Content-Type-Options","nosniff");
        return new WebResourceResponse(picture.type,null,200,"OK",headers,new ByteArrayInputStream(picture.data));
    }
    private void fallback(){
        new Handler(Looper.getMainLooper()).post(()->{
            if(!disposed&&!activity.isFinishing()&&!activity.isDestroyed())activity.textReader(item,message);
        });
    }
    @Override public void onReceivedError(WebView web,WebResourceRequest request,WebResourceError error){
        if(request.isForMainFrame())fallback();
    }
    @Override public void onReceivedHttpError(WebView web,WebResourceRequest request,WebResourceResponse response){
        if(request.isForMainFrame())fallback();
    }
    @Override public boolean onRenderProcessGone(WebView web,RenderProcessGoneDetail detail){
        fallback();return true;
    }
    @Override public boolean shouldOverrideUrlLoading(WebView web,WebResourceRequest request){
        Uri uri=request.getUrl();
        if(!disposed&&request.isForMainFrame()&&request.hasGesture()&&MailBody.webLink(uri.toString())){
            new AlertDialog.Builder(activity).setTitle("Open in browser?").setMessage(uri.toString())
                .setNegativeButton("Cancel",null).setPositiveButton("Open",(dialog,i)->{
                    try{activity.startActivity(new Intent(Intent.ACTION_VIEW,uri).addCategory(Intent.CATEGORY_BROWSABLE));}
                    catch(ActivityNotFoundException ex){Toast.makeText(activity,"No browser available",Toast.LENGTH_SHORT).show();}
                }).show();
        }
        return true;
    }
    void close(){
        disposed=true;
        if(client!=null)client.close();

        if(view.getParent() instanceof ViewGroup)((ViewGroup)view.getParent()).removeView(view);
        view.destroy();
        loaded.clear();
    }
}
