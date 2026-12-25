package uk.co.mymail.android;
import org.json.JSONObject;
import java.util.UUID;

final class Account {
    final String id, email, password, imap, smtp;
    final int smtpPort;
    Account(String email, String password, String imap, String smtp, int port) {
        this(UUID.randomUUID().toString(),email,password,imap,smtp,port);
    }
    Account(String id, String email, String password, String imap, String smtp, int port) {
        this.id=id; this.email=email.trim(); this.password=password; this.imap=imap.trim(); this.smtp=smtp.trim(); this.smtpPort=port;
        if (!this.email.contains("@") || password.isEmpty() || !host(this.imap) || !host(this.smtp) || (port!=465 && port!=587))
            throw new IllegalArgumentException("Enter a valid email, password, mail hosts and SMTP port 465 or 587");
    }
    private static boolean host(String s) { return s.matches("[A-Za-z0-9][A-Za-z0-9.-]*") && !s.endsWith("."); }
    JSONObject json() throws Exception {
        return new JSONObject().put("id",id).put("email",email).put("password",password).put("imap",imap).put("smtp",smtp).put("port",smtpPort);
    }
    static Account from(JSONObject j) throws Exception { return new Account(j.getString("id"),j.getString("email"),j.getString("password"),j.getString("imap"),j.getString("smtp"),j.getInt("port")); }
}
