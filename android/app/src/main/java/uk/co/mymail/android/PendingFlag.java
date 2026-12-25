package uk.co.mymail.android;

/** Called on the UI thread. The mailbox worker returns results in submission order. */
final class PendingFlag {
    private boolean confirmed,latest;
    private int pending;
    void begin(boolean before,boolean desired){
        if(pending++==0)confirmed=before;
        latest=desired;
    }
    boolean finish(boolean value,boolean success){
        if(success)confirmed=value;
        return --pending==0?confirmed:latest;
    }
}
