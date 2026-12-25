package uk.co.mymail.android;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.widget.FrameLayout;
import android.widget.TextView;

/** A horizontally swipeable mail row that leaves taps and vertical scrolling to its children/parent. */
final class SwipeRow extends FrameLayout {
    private final View foreground;
    private final TextView backdrop;
    private final boolean canDelete, canArchive;
    private final Runnable delete, archive;
    private final int slop;
    private static final int INVALID_POINTER_ID=-1;
    private float startX,startY;
    private int pointerId=INVALID_POINTER_ID;
    private boolean horizontal, vertical;
    private final float density;
    SwipeRow(Context context,View content,boolean canDelete,boolean canArchive,Runnable delete,Runnable archive){
        super(context);
        this.foreground=content;this.canDelete=canDelete;this.canArchive=canArchive;
        this.delete=delete;this.archive=archive;
        density=getResources().getDisplayMetrics().density;
        slop=ViewConfiguration.get(context).getScaledTouchSlop();
        setClipChildren(true);
        backdrop=new TextView(context);backdrop.setTextColor(Color.WHITE);backdrop.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
        backdrop.setTextSize(14);backdrop.setPadding(dp(20),0,dp(20),0);
        backdrop.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        backdrop.setVisibility(View.INVISIBLE);
        addView(backdrop,new FrameLayout.LayoutParams(LayoutParams.MATCH_PARENT,LayoutParams.MATCH_PARENT));
        addView(foreground,new FrameLayout.LayoutParams(LayoutParams.MATCH_PARENT,LayoutParams.WRAP_CONTENT));
    }
    private int dp(float value){return Math.round(value*density);}
    private boolean allowed(float dx){return dx<0?canDelete:dx>0&&canArchive;}
    @Override public boolean onInterceptTouchEvent(MotionEvent e){
        switch(e.getActionMasked()){
            case MotionEvent.ACTION_DOWN:
                startX=e.getX();startY=e.getY();pointerId=e.getPointerId(0);
                horizontal=false;vertical=false;foreground.animate().cancel();resetImmediately();
                return false;
            case MotionEvent.ACTION_MOVE:
                int index=e.findPointerIndex(pointerId);
                if(index<0||vertical)return false;
                float dx=e.getX(index)-startX,dy=e.getY(index)-startY;
                if(Math.abs(dy)>slop&&Math.abs(dy)>=Math.abs(dx)){vertical=true;return false;}
                if(Math.abs(dx)>slop&&Math.abs(dx)>Math.abs(dy)*1.35f&&allowed(dx)){
                    horizontal=true;getParent().requestDisallowInterceptTouchEvent(true);
                    drawOffset(dx);return true;
                }
                return false;
            case MotionEvent.ACTION_CANCEL:
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_POINTER_DOWN:
                pointerId=INVALID_POINTER_ID;return false;
            default:return false;
        }
    }
    private void drawOffset(float dx){
        float bounded=allowed(dx)?Math.max(-getWidth(),Math.min(getWidth(),dx)):0;
        foreground.setTranslationX(bounded);
        if(bounded==0){backdrop.setVisibility(View.INVISIBLE);return;}
        backdrop.setVisibility(View.VISIBLE);
        boolean right=bounded>0;
        backdrop.setBackgroundColor(right?0xff247347:0xffb32636);
        backdrop.setGravity(Gravity.CENTER_VERTICAL|(right?Gravity.LEFT:Gravity.RIGHT));
        backdrop.setText(right?"Archive":"Delete");
    }
    private void resetImmediately(){foreground.setTranslationX(0);backdrop.setVisibility(View.INVISIBLE);}
    private void resetAnimated(){
        foreground.animate().translationX(0).setDuration(130).withEndAction(()->backdrop.setVisibility(View.INVISIBLE)).start();
    }
    @Override public boolean onTouchEvent(MotionEvent e){
        if(!horizontal)return super.onTouchEvent(e);
        int index=e.findPointerIndex(pointerId);
        switch(e.getActionMasked()){
            case MotionEvent.ACTION_MOVE:
                if(index>=0)drawOffset(e.getX(index)-startX);
                return true;
            case MotionEvent.ACTION_UP:
                float dx=index<0?0:e.getX(index)-startX;
                boolean commit=allowed(dx)&&Math.abs(dx)>=Math.max(dp(72),getWidth()*0.30f);
                horizontal=false;pointerId=INVALID_POINTER_ID;
                getParent().requestDisallowInterceptTouchEvent(false);
                if(commit){resetImmediately();if(dx<0)delete.run();else archive.run();}
                else resetAnimated();
                return true;
            case MotionEvent.ACTION_CANCEL:
            case MotionEvent.ACTION_POINTER_DOWN:
            case MotionEvent.ACTION_POINTER_UP:
                horizontal=false;pointerId=INVALID_POINTER_ID;resetAnimated();
                getParent().requestDisallowInterceptTouchEvent(false);return true;
            default:return true;
        }
    }
}
