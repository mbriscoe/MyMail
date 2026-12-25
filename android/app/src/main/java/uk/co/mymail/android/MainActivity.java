package uk.co.mymail.android;

import android.app.*;
import android.os.*;
import android.content.*;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.*;
import android.view.*;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.*;
import org.json.*;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.*;
import javax.mail.Flags;

public class MainActivity extends Activity {
    private final ExecutorService executor=Executors.newSingleThreadExecutor();
    private final ArrayList<Account> accounts=new ArrayList<>();
    private final ArrayList<MailService.Item> messages=new ArrayList<>();
    private final Map<String,String> errors=new LinkedHashMap<>();
    private final Map<String,Integer> olderUnread=new HashMap<>();
    private final Map<String,TextView> unreadBadges=new LinkedHashMap<>();
    private final Map<String,MailboxWorker> workers=new HashMap<>();
    private final Map<MailService.Item,View> rows=new IdentityHashMap<>();
    private int mailEpoch;
    private final ExecutorService preloads=Executors.newFixedThreadPool(2);
    private final Map<String,java.util.concurrent.atomic.AtomicBoolean> preloadRuns=new HashMap<>();
    private MessageCache disk;
    private boolean preloadEnabled;
    private long stoppedAt;
    private MailService.Item opening;
    private final android.util.LruCache<String,MailBody> bodies=
        new android.util.LruCache<String,MailBody>(16*MailBody.MB){
            @Override protected int sizeOf(String key,MailBody body){
                return (int)Math.min(Integer.MAX_VALUE,body.cacheBytes()+4096);
            }
        };
    private AppUpdates updates;
    private Vault vault; private LinearLayout root,content,list,header; private TextView status;
    private String screen="inbox",category="Inbox",accountFilter="",query="";
    private boolean unreadOnly=false;
    private boolean dark=false,loading=false,storageFailed=false; private int generation=0;
    private int navy=0xff17273e,accent=0xff2563b0,paper,ink,muted,line,soft;
    private EditText composeTo,composeSubject,composeBody; private Spinner composeAccount;
    private CheckBox showPassword;
    private MailReader mailReader;
    private MailReader.Picture savingPicture;
    private static final int SAVE_PICTURE=107;
    private boolean downloadImages=true;
    private String draftAccount="",draftTo="",draftSubject="",draftBody="";
    private final String[] folders={"Inbox","Starred","Sent","Archive","Trash"};
    interface Work<T>{T run()throws Exception;}
    interface Done<T>{void done(T result);}
    @Override public void onCreate(Bundle b){super.onCreate(b);vault=new Vault(this);updates=new AppUpdates(this,vault);
        disk=new MessageCache(getApplicationContext());
        preloadEnabled=InboxPreloadJob.enabled(this);
        unreadOnly=b!=null&&b.getBoolean("unreadOnly");
        downloadImages=getPreferences(MODE_PRIVATE).getBoolean("downloadImages",true);
        dark=getPreferences(0).getBoolean("dark",false);
        try{
            JSONArray a=new JSONArray(vault.get("accounts","[]"));for(int i=0;i<a.length();i++)accounts.add(Account.from(a.getJSONObject(i)));
            JSONObject d=new JSONObject(vault.get("draft","{}"));draftAccount=d.optString("account");draftTo=d.optString("to");draftSubject=d.optString("subject");draftBody=d.optString("body");
        }catch(Exception e){storageFailed=true;}
        if(!storageFailed&&!accounts.isEmpty()){
            String last=getPreferences(MODE_PRIVATE).getString("selectedMailbox",accounts.get(0).id);
            accountFilter=last.isEmpty()||accounts.stream().anyMatch(a->a.id.equals(last))
                ? last : accounts.get(0).id;
        }
        if(!storageFailed)InboxPreloadJob.configure(this,preloadEnabled);
        inbox();if(storageFailed)alert("Encrypted storage unavailable","Existing data could not be decrypted. Do not add or remove accounts until the storage problem is resolved.");else if(!accounts.isEmpty())refresh();
    }
    @Override protected void onSaveInstanceState(Bundle state){
        super.onSaveInstanceState(state);
        state.putBoolean("unreadOnly",unreadOnly);
    }
    boolean canPresentUpdate(){return !loading&&screen.equals("inbox")&&!isFinishing();}
    @Override protected void onStart(){
        super.onStart();InboxPreloadJob.foreground=true;
        if(stoppedAt>0&&SystemClock.elapsedRealtime()-stoppedAt>5*60_000L&&screen.equals("inbox"))refresh();
    }
    @Override protected void onResume(){super.onResume();updates.resume();}
    @Override protected void onPause(){updates.pause();if(showPassword!=null)showPassword.setChecked(false);super.onPause();}
    @Override protected void onStop(){
        stoppedAt=SystemClock.elapsedRealtime();InboxPreloadJob.foreground=false;
        for(MailboxWorker worker:workers.values())worker.release();
        super.onStop();
    }
    @Override public void onDestroy(){
        cancelPreloads();preloads.shutdownNow();
        for(MailboxWorker worker:workers.values())worker.close();
        workers.clear();bodies.evictAll();updates.destroy();closeReader();executor.shutdownNow();super.onDestroy();
    }
    int dp(float n){return (int)(getResources().getDisplayMetrics().density*n+.5f);}
    GradientDrawable bg(int c,float radius){GradientDrawable g=new GradientDrawable();g.setColor(c);g.setCornerRadius(dp(radius));return g;}
    GradientDrawable outline(int c,float radius){GradientDrawable g=bg(c,radius);g.setStroke(dp(1),line);return g;}
    void colors(){paper=dark?0xff121c29:0xffffffff;ink=dark?0xffe8eef7:0xff30353b;muted=dark?0xff9daec0:0xff687689;line=dark?0xff334253:0xffe0e6ee;soft=dark?0xff1d2c3f:0xfff0f5fb;}
    TextView label(String s,int size,int c,boolean bold){TextView t=new TextView(this);t.setText(s);t.setTextSize(size);t.setTextColor(c);if(bold)t.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return t;}
    LinearLayout column(){LinearLayout v=new LinearLayout(this);v.setOrientation(LinearLayout.VERTICAL);return v;}
    LinearLayout row(){LinearLayout v=new LinearLayout(this);v.setOrientation(LinearLayout.HORIZONTAL);v.setGravity(Gravity.CENTER_VERTICAL);return v;}
    void pad(View v,int a,int b,int c,int d){v.setPadding(dp(a),dp(b),dp(c),dp(d));}
    void weight(LinearLayout l,View v){l.addView(v,new LinearLayout.LayoutParams(0,-2,1));}
    void fill(LinearLayout l,View v){l.addView(v,new LinearLayout.LayoutParams(-1,-2));}
    void gap(LinearLayout l,int n){View v=new View(this);l.addView(v,new LinearLayout.LayoutParams(1,dp(n)));}
    TextView action(String s,int color,Runnable run){TextView t=label(s,14,color,true);t.setGravity(Gravity.CENTER);t.setMinHeight(dp(48));pad(t,14,8,14,8);t.setClickable(true);t.setFocusable(true);t.setOnClickListener(v->run.run());return t;}
    TextView primary(String s,Runnable run){TextView t=action(s,Color.WHITE,run);t.setBackground(bg(accent,12));return t;}
    void separator(LinearLayout l){View v=new View(this);v.setBackgroundColor(line);l.addView(v,new LinearLayout.LayoutParams(-1,dp(1)));}
    ScrollView scroll(LinearLayout child){ScrollView s=new ScrollView(this);s.setFillViewport(true);s.addView(child);return s;}
    void base(String name,String title,boolean back){opening=null;rows.clear();closeReader();if(showPassword!=null){showPassword.setChecked(false);showPassword=null;}screen=name;generation++;colors();root=column();root.setBackgroundColor(paper);
        if(Build.VERSION.SDK_INT>=30)root.setOnApplyWindowInsetsListener((v,insets)->{android.graphics.Insets i=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());v.setPadding(i.left,i.top,i.right,i.bottom);return insets;});
        getWindow().setStatusBarColor(navy);getWindow().setNavigationBarColor(navy);
        setContentView(root);root.requestApplyInsets();
        header=row();header.setBackgroundColor(navy);pad(header,2,0,2,0);
        if(back)toolbarAction(R.drawable.ic_back,"Back",this::onBackPressed);
        else toolbarAction(R.drawable.ic_menu,"Folders and settings",this::navigation);
        TextView h=label(title,19,Color.WHITE,true);
        h.setSingleLine(true);h.setEllipsize(TextUtils.TruncateAt.END);
        weight(header,h);fill(root,header);
        content=column();root.addView(content,new LinearLayout.LayoutParams(-1,0,1));
    }
    void toolbarAction(int icon,String description,Runnable action){
        ImageButton button=iconButton(header,icon,Color.WHITE,description);
        button.setOnClickListener(v->action.run());
    }
    ImageButton iconButton(LinearLayout parent,int icon,int tint,String description){
        ImageButton button=new ImageButton(this);
        button.setBackground(new android.graphics.drawable.RippleDrawable(
            android.content.res.ColorStateList.valueOf(parent==header||dark?0x30ffffff:0x302563b0),
            null,bg(Color.WHITE,24)));
        button.setScaleType(ImageView.ScaleType.CENTER);
        button.setImageResource(icon);
        button.setColorFilter(tint);
        button.setContentDescription(description);
        button.setTooltipText(description);
        parent.addView(button,new LinearLayout.LayoutParams(dp(48),dp(48)));
        return button;
    }
    void footer(String text,Runnable run){LinearLayout f=column();pad(f,16,8,16,12);f.setBackgroundColor(paper);fill(f,primary(text,run));fill(root,f);}
    void alert(String title,String text){if(!isFinishing())new AlertDialog.Builder(this).setTitle(title).setMessage(text).setPositiveButton("OK",null).show();}
    void toast(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
    <T>void task(String title,Work<T> work,Done<T> success,Runnable failure){
        if(loading){toast("Please wait for the current operation");return;}loading=true;
        ProgressDialog dialog=new ProgressDialog(this);dialog.setMessage(title);dialog.setCancelable(false);dialog.show();
        executor.execute(()->{try{T result=work.run();runOnUiThread(()->{loading=false;if(isFinishing()||isDestroyed())return;dialog.dismiss();success.done(result);});}
        catch(Exception e){runOnUiThread(()->{loading=false;if(isFinishing()||isDestroyed())return;dialog.dismiss();if(failure!=null)failure.run();alert("MyMail",safeError(e));});}});
    }
    String safeError(Exception e){String n=e.getClass().getSimpleName();if(e instanceof javax.mail.AuthenticationFailedException)return "Authentication failed. Check your email address, app password and provider settings.";
        if(e instanceof javax.mail.MessagingException)return "Mail server operation failed ("+n+"). Check the connection, server settings and folder support.";
        return "Operation failed ("+n+"). Your changes may be incomplete. Refresh before retrying.";
    }
    void navigation(){
        List<String> options=new ArrayList<>(Arrays.asList(folders));options.add("Local draft");options.add("Accounts");options.add("App updates");options.add(dark?"Light appearance":"Dark appearance");
        new AlertDialog.Builder(this).setTitle("MyMail").setItems(options.toArray(new String[0]),(d,i)->{
            if(i<folders.length){category=folders[i];query="";clearMail();inbox();refresh();}
            else if(i==folders.length)compose(draftAccount,draftTo,draftSubject,draftBody);
            else if(i==folders.length+1)settings();
            else if(i==folders.length+2)updates.menu();
            else{dark=!dark;getPreferences(0).edit().putBoolean("dark",dark).apply();inbox();}
        }).show();
    }
    // Keep only the opaque account ID in preferences. Empty means the unified view.
    void rememberMailbox(String id){
        accountFilter=id;
        getPreferences(MODE_PRIVATE).edit().putString("selectedMailbox",id).apply();
    }
    void switchMailbox(String id){
        if(loading||id.equals(accountFilter))return;
        rememberMailbox(id);
        inbox();
    }
    TextView unreadBadge(String id,boolean selected){
        TextView badge=label("…",12,selected?accent:Color.WHITE,true);
        badge.setGravity(Gravity.CENTER);
        badge.setSingleLine(true);
        badge.setMinWidth(dp(21));badge.setMinHeight(dp(21));
        pad(badge,5,1,5,1);
        badge.setBackground(bg(selected?Color.WHITE:accent,18));
        unreadBadges.put(id,badge);
        return badge;
    }
    LinearLayout mailboxLabel(String id,String name,boolean selected){
        LinearLayout tab=row();
        TextView address=label(name,13,selected?Color.WHITE:ink,true);
        address.setSingleLine(true);
        address.setEllipsize(TextUtils.TruncateAt.MIDDLE);
        int width=getResources().getDisplayMetrics().widthPixels;
        address.setMaxWidth(Math.max(dp(100),Math.min(dp(236),width-dp(146))));
        tab.addView(address);
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-2,-2);
        lp.setMarginStart(dp(6));
        tab.addView(unreadBadge(id,selected),lp);
        return tab;
    }
    void addMailboxTab(LinearLayout tabs,HorizontalScrollView strip,String id,String name){
        boolean selected=accountFilter.equals(id);
        LinearLayout tab=mailboxLabel(id,name,selected);
        tab.setMinimumHeight(dp(48));
        tab.setOnClickListener(v->switchMailbox(id));
        tab.setFocusable(true);
        tab.setSelected(selected);
        tab.setBackground(new android.graphics.drawable.InsetDrawable(
            selected?bg(accent,20):outline(paper,20),0,dp(7),0,dp(7)));
        pad(tab,10,10,7,10);
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-2,-2);
        if(tabs.getChildCount()>0)lp.setMarginStart(dp(5));
        tabs.addView(tab,lp);
        if(selected)strip.post(()->{
            if(strip.isAttachedToWindow())strip.scrollTo(Math.max(0,tab.getLeft()-(strip.getWidth()-tab.getWidth())/2),0);
        });
    }
    void showMailboxes(LinearLayout top){
        unreadBadges.clear();
        if(accounts.isEmpty())return;
        if(accounts.size()==1){
            Account a=accounts.get(0);
            LinearLayout single=mailboxLabel(a.id,a.email,false);
            pad(single,4,8,0,0);fill(top,single);
        }else{
            HorizontalScrollView strip=new HorizontalScrollView(this);
            strip.setHorizontalScrollBarEnabled(false);
            LinearLayout tabs=row();
            strip.addView(tabs);
            addMailboxTab(tabs,strip,"","All accounts");
            for(Account a:accounts)addMailboxTab(tabs,strip,a.id,a.email);
            fill(top,strip);
        }
    }
    void styleUnreadFilter(ImageButton button){
        String action=unreadOnly?"Show all messages":"Unread only";
        button.setSelected(unreadOnly);
        button.setContentDescription(action);
        button.setTooltipText(action);
        button.setImageResource(unreadOnly?R.drawable.ic_filter_checked:R.drawable.ic_filter);
        button.setColorFilter(unreadOnly?Color.WHITE:ink);
        button.setBackground(new android.graphics.drawable.RippleDrawable(
            android.content.res.ColorStateList.valueOf(0x4089b8eb),
            new android.graphics.drawable.InsetDrawable(bg(unreadOnly?accent:Color.TRANSPARENT,18),dp(6)),
            bg(Color.WHITE,24)));
    }
    void unreadFilter(LinearLayout bar,ScrollView messagesView){
        ImageButton button=iconButton(bar,R.drawable.ic_filter,ink,"Unread only");
        styleUnreadFilter(button);
        button.setOnClickListener(v->{
            unreadOnly=!unreadOnly;
            styleUnreadFilter(button);
            renderList();
            messagesView.scrollTo(0,0);
        });
    }
    void searchBar(LinearLayout top,ScrollView messagesView){
        LinearLayout bar=row();
        status=label("",12,muted,false);pad(status,4,0,0,0);weight(bar,status);
        EditText search=new EditText(this);
        search.setSingleLine(true);search.setTextColor(ink);search.setHintTextColor(muted);
        search.setTextSize(14);search.setHint("Search loaded mail");
        search.setBackground(outline(paper,10));pad(search,10,7,10,7);
        search.setImeOptions(EditorInfo.IME_ACTION_SEARCH);
        search.setText(query);search.setSelection(query.length());weight(bar,search);
        ImageButton find=iconButton(bar,R.drawable.ic_search,ink,"Search messages");
        Runnable update=()->{
            boolean open=search.getVisibility()==View.VISIBLE;
            status.setVisibility(open?View.GONE:View.VISIBLE);
            String action=open?"Clear and close search":"Search messages";
            find.setImageResource(open?R.drawable.ic_close:R.drawable.ic_search);
            find.setContentDescription(action);find.setTooltipText(action);
        };
        search.setVisibility(query.isEmpty()?View.GONE:View.VISIBLE);
        update.run();
        search.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int st,int c,int a){}
            public void onTextChanged(CharSequence s,int st,int before,int c){
                query=s.toString();renderList();messagesView.scrollTo(0,0);
            }
            public void afterTextChanged(Editable e){}
        });
        find.setOnClickListener(v->{
            InputMethodManager keyboard=getSystemService(InputMethodManager.class);
            if(search.getVisibility()==View.VISIBLE){
                if(keyboard!=null)keyboard.hideSoftInputFromWindow(search.getWindowToken(),0);
                search.setText("");search.clearFocus();search.setVisibility(View.GONE);
            }else{
                search.setVisibility(View.VISIBLE);search.requestFocus();
                if(keyboard!=null)search.post(()->keyboard.showSoftInput(search,InputMethodManager.SHOW_IMPLICIT));
            }
            update.run();
        });
        unreadFilter(bar,messagesView);
        fill(top,bar);
    }
    void inbox(){
        base("inbox",category,false);
        toolbarAction(R.drawable.ic_accounts,"Accounts",this::accountPicker);
        toolbarAction(R.drawable.ic_refresh,"Refresh",this::refresh);
        toolbarAction(R.drawable.ic_compose,"Compose",()->compose(accountFilter,"","",""));
        LinearLayout top=column();pad(top,10,0,6,0);top.setBackgroundColor(soft);
        showMailboxes(top);
        list=column();ScrollView sc=scroll(list);
        searchBar(top,sc);
        if(!accounts.isEmpty()){fill(content,top);separator(content);}
        content.addView(sc,new LinearLayout.LayoutParams(-1,0,1));
        renderList();
    }
    void accountPicker(){
        List<String> opts=new ArrayList<>();opts.add("All accounts");for(Account a:accounts)opts.add(a.email);opts.add("Manage accounts");
        new AlertDialog.Builder(this).setTitle("Choose mailbox").setItems(opts.toArray(new String[0]),(d,i)->{
            if(i==opts.size()-1)settings();else switchMailbox(i==0?"":accounts.get(i-1).id);
        }).show();
    }
    SharedPreferences importanceFor(Account account){
        return getSharedPreferences("important-"+account.id,MODE_PRIVATE);
    }
    void toggleImportant(MailService.Item item){
        boolean important=!item.important;
        SharedPreferences.Editor edit=importanceFor(item.account).edit();
        if(important)edit.putBoolean(item.importanceKey,true);
        else edit.remove(item.importanceKey);
        edit.apply();
        for(MailService.Item m:messages){
            if(m.account.id.equals(item.account.id)&&m.importanceKey.equals(item.importanceKey))
                {m.important=important;rows.remove(m);}
        }
        renderList();
        Toast.makeText(this,important?"Marked important":"Removed importance",Toast.LENGTH_SHORT).show();
    }
    void messageButton(LinearLayout parent,int icon,int tint,String action,Runnable run){
        ImageButton button=iconButton(parent,icon,tint,action);
        button.setScaleType(ImageView.ScaleType.FIT_CENTER);
        pad(button,14,14,14,14);
        button.setOnClickListener(v->run.run());
    }
    LinearLayout messageActionsRow(MailService.Item m){
        LinearLayout actions=row();
        messageButton(actions,m.starred?R.drawable.ic_star_filled:R.drawable.ic_star,
            m.starred?(dark?0xffffce61:0xffa36a00):muted,m.starred?"Unstar":"Star",
            ()->changeFlag(m,Flags.Flag.FLAGGED,!m.starred));
        messageButton(actions,m.important?R.drawable.ic_flag_filled:R.drawable.ic_flag,
            m.important?(dark?0xffff9978:0xffc43d16):muted,m.important?"Remove importance":"Mark important",
            ()->toggleImportant(m));
        messageButton(actions,m.read?R.drawable.ic_mail_open:R.drawable.ic_mail_unread,
            m.read?muted:(dark?0xff95c6ff:accent),m.read?"Mark unread":"Mark read",
            ()->changeFlag(m,Flags.Flag.SEEN,!m.read));
        return actions;
    }
    boolean matchesFolderAndSearch(MailService.Item m,String q){
        if(category.equals("Starred")&&!m.starred)return false;
        return q.isEmpty()||(m.subject+" "+m.sender+" "+m.address).toLowerCase(Locale.ROOT).contains(q);
    }
    Map<String,String> unreadCounts(){
        String q=query.toLowerCase(Locale.ROOT).trim();
        Map<String,Integer> loaded=new HashMap<>();
        for(MailService.Item m:messages){
            if(!m.read&&matchesFolderAndSearch(m,q))loaded.merge(m.account.id,1,Integer::sum);
        }
        Map<String,String> counts=new HashMap<>();
        long total=0;
        boolean partial=false,any=false;
        for(Account a:accounts){
            Integer older=olderUnread.get(a.id);
            if(older==null){
                counts.put(a.id,"—");
                partial=true;
                continue;
            }
            any=true;
            if(!q.isEmpty())older=0;
            int count=loaded.getOrDefault(a.id,0)+Math.max(0,older);
            counts.put(a.id,count+(older<0?"+":""));
            partial|=older<0;
            total+=count;
        }
        counts.put("",any?total+(partial?"+":""):"—");
        return counts;
    }
    void updateUnreadBadges(){
        Map<String,String> counts=unreadCounts();
        for(Map.Entry<String,TextView> entry:unreadBadges.entrySet()){
            String count=counts.get(entry.getKey());
            TextView badge=entry.getValue();
            badge.setText(count);
            String description=count.equals("—")?"Unread count unavailable"
                :count.endsWith("+")?"At least "+count.substring(0,count.length()-1)+" unread"
                :count+" unread";
            badge.setContentDescription(description);
            ((View)badge.getParent()).setTooltipText(description);
        }
    }
    List<MailService.Item> visibleMessages(){
        List<MailService.Item> items=new ArrayList<>();String q=query.toLowerCase(Locale.ROOT).trim();
        for(MailService.Item m:messages){
            if(!accountFilter.isEmpty()&&!m.account.id.equals(accountFilter))continue;
            if(unreadOnly&&m.read)continue;
            if(!matchesFolderAndSearch(m,q))continue;
            items.add(m);
        }
        items.sort((a,b)->a.important==b.important
            ? Long.compare(b.date,a.date) : Boolean.compare(b.important,a.important));
        return items;
    }
    void renderList(){
        if(!screen.equals("inbox")||list==null)return;list.removeAllViews();
        updateUnreadBadges();
        List<MailService.Item> items=visibleMessages();
        List<String> issues=new ArrayList<>();
        for(Account a:accounts)if((accountFilter.isEmpty()||accountFilter.equals(a.id))&&errors.containsKey(a.id))
            issues.add(errors.get(a.id));
        long unread=items.stream().filter(m->!m.read).count();
        String count=unreadOnly?unread+" unread loaded":items.size()+" loaded · "+unread+" unread";
        boolean syncing=workers.values().stream().anyMatch(w->w.refreshing);
        status.setText(count+(syncing?" · Syncing…":"")+(issues.isEmpty()?"":" · Sync issue"));
        if(!issues.isEmpty()){TextView t=action("View sync issues",accent,()->alert("Sync issues",String.join("\n",issues)));fill(list,t);}
        if(accounts.isEmpty()||items.isEmpty()){
            if(syncing&&messages.isEmpty()){
                ProgressBar progress=new ProgressBar(this);
                list.addView(progress,new LinearLayout.LayoutParams(-1,dp(48)));return;
            }
            LinearLayout empty=column();empty.setGravity(Gravity.CENTER);pad(empty,24,55,24,24);
            TextView icon=label("✉",46,muted,false);empty.addView(icon);gap(empty,12);
            String title=accounts.isEmpty()?"Connect your first account":unreadOnly?"No unread messages loaded":"No messages to display";
            TextView heading=label(title,20,ink,true);heading.setGravity(Gravity.CENTER);fill(empty,heading);gap(empty,8);
            String help=accounts.isEmpty()?"Add an IMAP / SMTP account to start reading mail."
                :unreadOnly?"Tap the blue filter icon to include read messages.":"Refresh your mailbox or change the search.";
            TextView hint=label(help,14,muted,false);hint.setGravity(Gravity.CENTER);fill(empty,hint);gap(empty,18);
            if(accounts.isEmpty())empty.addView(primary("Add account",this::addAccount));fill(list,empty);return;
        }
        String swipeHint=category.equals("Trash")?"Swipe right to archive":category.equals("Archive")?"Swipe left to delete":"Swipe left to delete  ·  Swipe right to archive";
        Configuration config=getResources().getConfiguration();
        boolean stacked=config.screenWidthDp<340*Math.max(1f,config.fontScale);
        SimpleDateFormat sdf=new SimpleDateFormat("d MMM",Locale.UK);
        for(MailService.Item m:items){
            View existing=rows.get(m);
            if(existing!=null){fill(list,existing);continue;}
            LinearLayout card=stacked?column():row();
            pad(card,14,7,4,stacked?0:7);card.setBackgroundColor(m.read?paper:soft);
            LinearLayout data=column();
            TextView sender=label(m.sender,15,ink,!m.read);
            sender.setSingleLine(true);sender.setEllipsize(TextUtils.TruncateAt.END);
            sender.setIncludeFontPadding(false);fill(data,sender);
            TextView subject=label(m.subject,14,ink,!m.read);
            subject.setMaxLines(2);subject.setEllipsize(TextUtils.TruncateAt.END);
            subject.setIncludeFontPadding(false);gap(data,2);fill(data,subject);
            LinearLayout meta=row();
            if(m.date>0)meta.addView(label(sdf.format(new Date(m.date)),11,muted,false));
            if(accountFilter.isEmpty()&&accounts.size()>1){
                TextView address=label((m.date>0?"  ·  ":"")+m.account.email,11,muted,false);
                address.setSingleLine(true);address.setEllipsize(TextUtils.TruncateAt.MIDDLE);
                weight(meta,address);
            }
            LinearLayout actions=messageActionsRow(m);
            if(stacked){
                fill(card,data);
                LinearLayout bottom=row();weight(bottom,meta);bottom.addView(actions);fill(card,bottom);
            }else{
                gap(data,2);fill(data,meta);weight(card,data);card.addView(actions);
            }
            card.setTooltipText(swipeHint);
            card.setOnClickListener(v->openMessage(m));card.setFocusable(true);
            SwipeRow swipe=new SwipeRow(this,card,!category.equals("Trash"),!category.equals("Archive"),
                ()->swipeMove(m,"Trash"),()->swipeMove(m,"Archive"));
            LinearLayout entry=column();fill(entry,swipe);separator(entry);
            rows.put(m,entry);fill(list,entry);
        }
    }
    private MailboxWorker worker(Account a){
        return workers.computeIfAbsent(a.id,id->new MailboxWorker(a));
    }
    private boolean active(MailboxWorker worker,Account a){
        return !isDestroyed()&&!isFinishing()&&workers.get(a.id)==worker;
    }
    void swipeMove(MailService.Item m,String target){
        if(!messages.remove(m))return;
        MailboxWorker worker=worker(m.account);
        int epoch=mailEpoch;
        worker.revision++;
        rows.remove(m);bodies.remove(MessageCache.identity(m));
        if(screen.equals("reader"))inbox();else renderList();
        worker.submit(()->worker.move(m,target),(ok,error)->{
            if(!active(worker,m.account)||error==null)return;
            if(epoch==mailEpoch){messages.add(m);renderList();}
            toast("Could not confirm move to "+target+". Refresh to check the mailbox.");
        });
    }
    void clearMail(){
        cancelPreloads();mailEpoch++;
        messages.clear();errors.clear();olderUnread.clear();rows.clear();
    }
    void refresh(){
        if(accounts.isEmpty()){renderList();return;}
        final String folder=category;
        for(Account a:new ArrayList<>(accounts)){
            MailboxWorker w=worker(a);
            if(w.refreshing&&w.refreshId==mailEpoch)continue;
            int epoch=mailEpoch,revision=w.revision;
            w.refreshing=true;w.refreshId=epoch;
            w.submit(()->w.list(folder),(page,error)->{
                if(!active(w,a)||epoch!=mailEpoch)return;
                w.refreshing=false;
                // A later user action owns the visible row, never overwrite it with an older snapshot.
                if(w.revision==revision){
                    if(error!=null)errors.put(a.id,a.email+" — "+safeError(error));
                    else{
                        errors.remove(a.id);
                        messages.removeIf(m->{
                            if(!m.account.id.equals(a.id))return false;
                            rows.remove(m);return true;
                        });
                        SharedPreferences important=importanceFor(a);
                        for(MailService.Item m:page.items)m.important=important.getBoolean(m.importanceKey,false);
                        messages.addAll(page.items);
                        olderUnread.put(a.id,page.olderUnread);
                        startPreload(a,page.items);
                    }
                }
                renderList();
            });
        }
        renderList();
    }
    void changeFlag(MailService.Item m,Flags.Flag flag,boolean value){
        if(!messages.contains(m))return;
        MailboxWorker w=worker(m.account);
        w.revision++;
        boolean star=flag==Flags.Flag.FLAGGED;
        PendingFlag pending=star?m.starChanges:m.seenChanges;
        pending.begin(star?m.starred:m.read,value);
        if(star)m.starred=value;else m.read=value;
        rows.remove(m);renderList();
        w.submit(()->w.flag(m,flag,value),(ok,error)->{
            if(!active(w,m.account))return;
            boolean resolved=pending.finish(value,error==null);
            if(resolved!=(star?m.starred:m.read)){
                if(star)m.starred=resolved;else m.read=resolved;
                rows.remove(m);renderList();
                toast("Could not sync the "+(star?"star":"read status")+". Previous setting restored.");
            }
        });
    }
    private void cancelPreloads(){
        for(java.util.concurrent.atomic.AtomicBoolean run:preloadRuns.values())run.set(false);
        preloadRuns.clear();
    }
    private void rememberBody(MailService.Item item,MailBody body){
        if(body.cacheBytes()<8*MailBody.MB-4096)bodies.put(MessageCache.identity(item),body);
    }
    private void startPreload(Account a,List<MailService.Item> items){
        if(!preloadEnabled)return;
        java.util.concurrent.atomic.AtomicBoolean live=new java.util.concurrent.atomic.AtomicBoolean(true);
        java.util.concurrent.atomic.AtomicBoolean old=preloadRuns.put(a.id,live);
        if(old!=null)old.set(false);
        long stamp=MessageCache.generation();
        List<MailService.Item> plan=MailPreloader.plan(items,60,8*MailBody.MB);
        plan.removeIf(item->bodies.get(MessageCache.identity(item))!=null);
        if(plan.isEmpty())return;
        preloads.execute(()->MailPreloader.warm(disk,plan,null,
            ()->live.get()&&stamp==MessageCache.generation(),(item,body)->runOnUiThread(()->{
                if(!live.get()||stamp!=MessageCache.generation()||!messages.contains(item))return;
                rememberBody(item,body);
                if(opening==item)showBody(item,body);
            }),stamp));
    }
    void openMessage(MailService.Item m){
        if(!messages.contains(m))return;
        MailboxWorker w=worker(m.account);w.revision++;
        MailBody cached=bodies.get(MessageCache.identity(m));
        if(cached!=null){showBody(m,cached);return;}
        base("opening","Message",true);
        opening=m;
        int request=generation;
        LinearLayout panel=column();pad(panel,16,16,16,16);
        fill(panel,label(m.subject,20,ink,true));gap(panel,8);
        fill(panel,label(m.sender,15,ink,true));fill(panel,label(m.address,13,muted,false));
        gap(panel,18);fill(panel,new ProgressBar(this));fill(content,panel);
        if(!preloadEnabled){fetchBody(m,w,request);return;}
        executor.execute(()->{
            MailBody saved=disk.read(m);
            runOnUiThread(()->{
                if(!active(w,m.account)||request!=generation)return;
                if(saved==null){fetchBody(m,w,request);return;}
                rememberBody(m,saved);showBody(m,saved);
            });
        });
    }
    private void fetchBody(MailService.Item m,MailboxWorker w,int request){
        w.submit(()->w.body(m),(body,error)->{
            if(!active(w,m.account)||request!=generation)return;
            if(error!=null){inbox();alert("Could not open message",safeError(error));return;}
            rememberBody(m,body);
            if(preloadEnabled){
                long stamp=MessageCache.generation();
                executor.execute(()->disk.save(m,body,stamp));
            }
            showBody(m,body);
        });
    }
    void showBody(MailService.Item m,MailBody body){
        reader(m,body,downloadImages);
        if(!m.read)changeFlag(m,Flags.Flag.SEEN,true);
    }
    void closeReader(){
        if(mailReader!=null){mailReader.close();mailReader=null;}
    }
    void reader(MailService.Item m,MailBody body,boolean remote){
        base("reader","Message",true);
        toolbarAction(R.drawable.ic_reply,"Reply",()->compose(m.account.id,m.address,m.subject.toLowerCase(Locale.ROOT).startsWith("re:")?m.subject:"Re: "+m.subject,"\n\n— Original message —\n"+body.quote));
        toolbarAction(R.drawable.ic_more,"Message actions",()->messageActions(m,body));
        if(!remote&&body.hasRemote){
            fill(content,action("Load images for this message",dark?0xff95c6ff:accent,()->reader(m,body,true)));
        }
        try{
            mailReader=new MailReader(this,m,body,remote,dark);
            content.addView(mailReader.view,new LinearLayout.LayoutParams(-1,0,1));
        }catch(RuntimeException unavailable){textReader(m,body);}
    }
    void textReader(MailService.Item m,MailBody body){
        closeReader();
        content.removeAllViews();
        LinearLayout panel=column();pad(panel,16,16,16,16);
        fill(panel,label(m.subject,20,ink,true));fill(panel,label(m.sender,15,ink,true));
        fill(panel,label(m.address,14,muted,false));gap(panel,12);
        TextView text=label(body.quote.isEmpty()?"No text alternative for this message.":body.quote,16,ink,false);
        text.setTextIsSelectable(true);fill(panel,text);
        content.addView(scroll(panel),new LinearLayout.LayoutParams(-1,0,1));
    }
    void savePicture(MailReader.Picture picture){
        Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(picture.type).putExtra(Intent.EXTRA_TITLE,"MyMail-image."+picture.type.substring(6));
        savingPicture=picture;
        try{startActivityForResult(save,SAVE_PICTURE);}
        catch(ActivityNotFoundException ex){savingPicture=null;toast("No file picker is available.");}
    }
    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){
        super.onActivityResult(requestCode,resultCode,data);
        if(requestCode!=SAVE_PICTURE)return;
        MailReader.Picture picture=savingPicture;savingPicture=null;
        if(resultCode!=RESULT_OK||data==null||data.getData()==null)return;
        if(picture==null){toast("Please select the image again.");return;}
        task("Saving image…",()->{
            try(java.io.OutputStream out=getContentResolver().openOutputStream(data.getData(),"wt")){
                if(out==null)throw new java.io.IOException("Cannot save image");
                out.write(picture.data);
            }
            return true;
        },ok->toast("Image saved"),null);
    }
    void messageActions(MailService.Item m,MailBody body){
        String[] opts={m.starred?"Unstar":"Star","Mark unread","Archive",category.equals("Trash")?"Restore to Inbox":"Move to Trash","Forward",mailReader==null?"Show HTML":"Show plain text"};
        new AlertDialog.Builder(this).setTitle("Message actions").setItems(opts,(d,i)->{
            if(i==0){changeFlag(m,Flags.Flag.FLAGGED,!m.starred);toast(m.starred?"Starred":"Unstarred");}
            if(i==1){changeFlag(m,Flags.Flag.SEEN,false);inbox();}
            if(i==2||i==3){
                String target=i==2?"Archive":category.equals("Trash")?"Inbox":"Trash";
                new AlertDialog.Builder(this).setTitle("Move message to "+target+"?").setNegativeButton("Cancel",null)
                    .setPositiveButton("Move",(a,b)->swipeMove(m,target)).show();
            }
            if(i==5){if(mailReader==null)reader(m,body,downloadImages);else textReader(m,body);}
            if(i==4)compose(m.account.id,"","Fwd: "+m.subject,"\n\n— Forwarded message —\n"+body.quote);
        }).show();
    }
    EditText field(LinearLayout parent,String title,String value,int input){
        fill(parent,label(title,13,muted,true));gap(parent,5);EditText e=new EditText(this);e.setText(value);e.setInputType(input);e.setTextSize(16);e.setTextColor(ink);e.setHintTextColor(muted);e.setBackground(outline(paper,10));pad(e,12,10,12,10);fill(parent,e);gap(parent,12);return e;
    }
    void settings(){
        base("settings","Accounts",true);LinearLayout panel=column();pad(panel,20,18,20,20);
        fill(panel,label("Connected accounts",21,ink,true));gap(panel,12);
        for(Account a:accounts){LinearLayout item=row();pad(item,10,9,5,9);item.setBackground(bg(soft,10));LinearLayout descr=column();fill(descr,label(a.email,15,ink,true));fill(descr,label(a.imap,12,muted,false));weight(item,descr);item.addView(action("Remove",accent,()->remove(a)));fill(panel,item);gap(panel,8);}
        if(accounts.isEmpty())fill(panel,label("No accounts connected.",15,muted,false));gap(panel,15);fill(panel,primary("Add IMAP / SMTP account",this::addAccount));gap(panel,20);
        fill(panel,label("Appearance",18,ink,true));Switch sw=new Switch(this);sw.setText("Dark mode");sw.setTextColor(ink);sw.setChecked(dark);sw.setOnCheckedChangeListener((v,c)->{dark=c;getPreferences(0).edit().putBoolean("dark",c).apply();settings();});fill(panel,sw);gap(panel,20);
        fill(panel,label("Background downloads",18,ink,true));
        Switch preload=new Switch(this);
        preload.setText("Preload messages");preload.setTextColor(ink);
        preload.setMinHeight(dp(48));preload.setChecked(preloadEnabled);
        preload.setOnCheckedChangeListener((button,enabled)->{
            preloadEnabled=enabled;
            InboxPreloadJob.configure(this,enabled);
            if(!enabled){
                cancelPreloads();bodies.evictAll();disk.clear();
            }else{
                for(Account account:accounts){
                    List<MailService.Item> current=new ArrayList<>();
                    for(MailService.Item item:messages)if(item.account.id.equals(account.id))current.add(item);
                    startPreload(account,current);
                }
            }
        });
        fill(panel,preload);
        fill(panel,label("Download recent mail during refresh and periodically on unmetered networks. Large messages load on tap. Turn off to clear preloaded mail.",13,muted,false));
        gap(panel,20);
        fill(panel,label("Message images",18,ink,true));
        Switch images=new Switch(this);
        images.setText("Download remote images");images.setChecked(downloadImages);images.setTextColor(ink);
        images.setMinHeight(dp(48));
        images.setOnCheckedChangeListener((button,checked)->{
            downloadImages=checked;
            getPreferences(MODE_PRIVATE).edit().putBoolean("downloadImages",checked).apply();
        });
        fill(panel,images);
        fill(panel,label("Images load when you open mail. Remote images can tell senders you opened a message. Turn this off to load them individually.",13,muted,false));
        gap(panel,20);
        fill(panel,label("MyMail Android 0.1.11",13,muted,false));fill(panel,label("Standalone mail client • Android development preview",12,muted,false));fill(content,scroll(panel));
    }
    void saveAccounts()throws Exception{JSONArray arr=new JSONArray();for(Account a:accounts)arr.put(a.json());vault.put("accounts",arr.toString());}
    void remove(Account a){if(storageFailed)return;new AlertDialog.Builder(this).setTitle("Remove "+a.email+"?").setMessage("This removes the account and saved credentials from this phone, not your server mailbox.").setNegativeButton("Cancel",null).setPositiveButton("Remove",(d,i)->{
        int index=accounts.indexOf(a);accounts.remove(a);try{saveAccounts();}catch(Exception e){accounts.add(index,a);alert("Could not remove account","Encrypted storage could not be updated.");return;}
        MailboxWorker removed=workers.remove(a.id);
        if(removed!=null)removed.close();
        cancelPreloads();bodies.evictAll();disk.clear();
        importanceFor(a).edit().clear().apply();
        messages.removeIf(m->m.account.id.equals(a.id));errors.remove(a.id);olderUnread.remove(a.id);
        if(accountFilter.equals(a.id))rememberMailbox(accounts.isEmpty()?"":accounts.get(0).id);
        settings();
    }).show();}
    void addAccount(){
        if(storageFailed){alert("Storage unavailable","Cannot safely save account data.");return;}
        base("add","Add account",true);LinearLayout form=column();pad(form,20,18,20,18);
        fill(form,label("Connect your mailbox",22,ink,true));gap(form,6);fill(form,label("Use your provider's app password where required. Passwords are stored in Android Keystore-encrypted storage.",14,muted,false));gap(form,18);
        EditText email=field(form,"Email address","",android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        EditText pass=field(form,"Password or app password","",android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD);
        showPassword=new CheckBox(this);showPassword.setText("Show password");showPassword.setTextColor(ink);
        showPassword.setMinHeight(dp(48));showPassword.setChecked(false);
        showPassword.setOnCheckedChangeListener((button,visible)->{
            int start=pass.getSelectionStart(),end=pass.getSelectionEnd();
            pass.setTransformationMethod(visible?null:android.text.method.PasswordTransformationMethod.getInstance());
            if(start>=0&&end>=0)pass.setSelection(Math.min(start,pass.length()),Math.min(end,pass.length()));
        });
        fill(form,showPassword);gap(form,8);
        EditText imap=field(form,"IMAP server (TLS port 993)","",android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_URI);
        EditText smtp=field(form,"SMTP server","",android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_URI);
        EditText port=field(form,"SMTP port (465 TLS / 587 STARTTLS)","587",android.text.InputType.TYPE_CLASS_NUMBER);
        fill(form,action("Use Gmail server settings",accent,()->{imap.setText("imap.gmail.com");smtp.setText("smtp.gmail.com");port.setText("587");}));
        fill(content,scroll(form));footer("Verify & connect",()->{
            try{Account a=new Account(email.getText().toString(),pass.getText().toString(),imap.getText().toString(),smtp.getText().toString(),Integer.parseInt(port.getText().toString()));
                if(accounts.stream().anyMatch(x->x.email.equalsIgnoreCase(a.email)))throw new IllegalArgumentException("This email is already connected.");
                task("Verifying IMAP and SMTP…",()->{MailService.verify(a);return a;},verified->{accounts.add(verified);try{saveAccounts();}catch(Exception e){accounts.remove(verified);alert("Account not saved","Encrypted storage could not be updated.");return;}category="Inbox";query="";clearMail();rememberMailbox(verified.id);inbox();refresh();},null);
            }catch(IllegalArgumentException e){alert("Check account details",e.getMessage());}
        });
    }
    void compose(String id,String to,String subject,String body){
        if(accounts.isEmpty()){alert("Connect an account","Add an account before composing mail.");return;}
        base("compose","New message",true);
        LinearLayout form=column();pad(form,18,17,18,18);fill(form,label("From",13,muted,true));
        composeAccount=new Spinner(this);ArrayAdapter<String> adapter=new ArrayAdapter<String>(this,android.R.layout.simple_spinner_item,accounts.stream().map(a->a.email).toArray(String[]::new)){@Override public View getView(int p,View v,ViewGroup parent){TextView t=(TextView)super.getView(p,v,parent);t.setTextColor(ink);pad(t,12,10,12,10);return t;}@Override public View getDropDownView(int p,View v,ViewGroup parent){TextView t=(TextView)super.getDropDownView(p,v,parent);t.setTextColor(ink);t.setBackgroundColor(paper);pad(t,12,12,12,12);return t;}};adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);composeAccount.setAdapter(adapter);for(int i=0;i<accounts.size();i++)if(accounts.get(i).id.equals(id))composeAccount.setSelection(i);fill(form,composeAccount);gap(form,14);
        composeTo=field(form,"To",to,android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);composeSubject=field(form,"Subject",subject,android.text.InputType.TYPE_CLASS_TEXT);
        composeBody=field(form,"Message",body,android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE|android.text.InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);composeBody.setGravity(Gravity.TOP);composeBody.setMinLines(10);
        content.addView(scroll(form),new LinearLayout.LayoutParams(-1,0,1));
        toolbarAction(R.drawable.ic_save,"Save draft",()->{if(saveDraft())inbox();});
        toolbarAction(R.drawable.ic_send,"Send message",this::confirmSend);
    }
    boolean saveDraft(){
        try{if(storageFailed)throw new IllegalStateException();Account a=accounts.get(composeAccount.getSelectedItemPosition());String to=composeTo.getText().toString(),s=composeSubject.getText().toString(),b=composeBody.getText().toString();vault.put("draft",new JSONObject().put("account",a.id).put("to",to).put("subject",s).put("body",b).toString());draftAccount=a.id;draftTo=to;draftSubject=s;draftBody=b;toast("Draft saved on this phone");return true;}catch(Exception e){alert("Draft not saved","Encrypted storage is unavailable.");return false;}
    }
    void confirmSend(){
        Account a=accounts.get(composeAccount.getSelectedItemPosition());String to=composeTo.getText().toString().trim(),subject=composeSubject.getText().toString(),body=composeBody.getText().toString();
        try{if(javax.mail.internet.InternetAddress.parse(to,true).length==0)throw new IllegalArgumentException();for(javax.mail.internet.InternetAddress x:javax.mail.internet.InternetAddress.parse(to,true))x.validate();}catch(Exception e){alert("Recipient required","Enter a valid recipient email address.");return;}
        new AlertDialog.Builder(this).setTitle("Send this message?").setMessage("From: "+a.email+"\nTo: "+to).setNegativeButton("Cancel",null).setPositiveButton("Send",(d,i)->task("Sending message…",()->MailService.send(a,to,subject,body),copied->{
            if(draftAccount.equals(a.id)&&draftTo.equals(to)&&draftSubject.equals(subject)&&draftBody.equals(body))try{vault.put("draft","{}");draftAccount=draftTo=draftSubject=draftBody="";}catch(Exception e){toast("Sent, but the local draft could not be removed");}
            inbox();toast(copied?"Message sent":"Message sent; Sent-folder copy could not be saved");
        },null)).show();
    }
    @Override public void onBackPressed(){if(loading)return;if(screen.equals("compose"))new AlertDialog.Builder(this).setTitle("Leave message?").setItems(new String[]{"Save local draft","Discard changes","Keep writing"},(d,i)->{if(i==0&&saveDraft()||i==1)inbox();}).show();else if(screen.equals("add"))settings();else if(!screen.equals("inbox"))inbox();else super.onBackPressed();}
}
