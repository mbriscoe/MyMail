package uk.co.mymail.android;

import java.io.IOException;
import java.net.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import okhttp3.*;

/** Each open message gets an isolated, cancellable image client. */
final class RemotePictures {
    private final OkHttpClient client=new OkHttpClient.Builder()
        .proxy(Proxy.NO_PROXY).cookieJar(CookieJar.NO_COOKIES)
        .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
        .callTimeout(12,TimeUnit.SECONDS).connectTimeout(5,TimeUnit.SECONDS).readTimeout(6,TimeUnit.SECONDS)
        .dns(host->{
            List<InetAddress> addresses=new ArrayList<>();
            for(InetAddress address:Dns.SYSTEM.lookup(host))if(isPublic(address))addresses.add(address);
            if(addresses.isEmpty())throw new UnknownHostException("Non-public image host");
            return addresses;
        }).build();
    private volatile boolean closed;
    private final java.util.concurrent.Semaphore slots=new java.util.concurrent.Semaphore(3);
    private volatile int remaining=16*MailBody.MB;
    private synchronized boolean charge(int bytes){
        if(bytes>remaining)return false;
        remaining-=bytes;
        return true;
    }

    static boolean isPublic(InetAddress address){
        if(address.isAnyLocalAddress()||address.isLoopbackAddress()||address.isLinkLocalAddress()
                ||address.isSiteLocalAddress()||address.isMulticastAddress())return false;
        byte[] ip=address.getAddress();
        int a=ip[0]&255,b=ip[1]&255;
        if(ip.length==16){
            return (a&0xe0)==0x20&&!(a==0x20&&b==2)&&!(a==0x20&&b==1&&ip[2]==0&&ip[3]==0);
        }
        return a!=0&&a<224&&!(a==100&&b>=64&&b<=127)&&!(a==198&&(b==18||b==19))
            &&!(a==192&&b==0&&ip[2]==0);
    }
    static boolean allowed(HttpUrl url){
        if(url==null||!url.isHttps()||url.port()!=443||!url.username().isEmpty()||!url.password().isEmpty())return false;
        String host=url.host();
        // Exclude literal addresses, single-label hosts and local naming domains before DNS.
        return host.contains(".")&&!host.contains(":")&&!host.matches("[0-9.]+")
            &&!host.endsWith(".local")&&!host.endsWith(".localhost")&&!host.endsWith(".invalid");
    }
    byte[] fetch(String location)throws IOException{
        try{slots.acquire();}catch(InterruptedException e){Thread.currentThread().interrupt();return null;}
        try{return download(location);}finally{slots.release();}
    }
    private byte[] download(String location)throws IOException{
        HttpUrl url=HttpUrl.parse(location);
        for(int hops=0;hops<=4&&!closed&&remaining>0&&allowed(url);hops++){
            Request request=new Request.Builder().url(url).header("Accept","image/*").build();
            try(Response response=client.newCall(request).execute()){
                if(response.isRedirect()){
                    String target=response.header("Location");
                    if(target==null)return null;
                    url=url.resolve(target);
                    continue;
                }
                ResponseBody body=response.body();
                int limit=Math.min(remaining,MailBody.MAX_IMAGE);
                if(!response.isSuccessful()||body==null||body.contentLength()>limit)return null;
                java.io.InputStream metered=new java.io.FilterInputStream(body.byteStream()){
                    @Override public int read(byte[] buf,int off,int len)throws IOException{
                        if(closed)throw new IOException("Image transfer ended");
                        int n=super.read(buf,off,Math.max(1,Math.min(len,remaining)));
                        if(n>0&&!charge(n))throw new IOException("Message image limit reached");
                        return n;
                    }
                };
                return MailBody.readImage(metered,limit);
            }
        }
        return null;
    }
    void close(){
        closed=true;
        client.dispatcher().cancelAll();
        client.connectionPool().evictAll();
    }
}
