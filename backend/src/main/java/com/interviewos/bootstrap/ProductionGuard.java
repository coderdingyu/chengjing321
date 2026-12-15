package com.interviewos.bootstrap;
import com.interviewos.identity.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/** NFR-DEP-01: fail closed with weak deployment secrets; retire public demo credentials. */
@Component @Profile("prod")
public class ProductionGuard implements CommandLineRunner {
    private final UserRepository users;private final String secret,url,publicUrl;
    public ProductionGuard(UserRepository users,@Value("${interviewos.jwt.secret}")String secret,@Value("${spring.datasource.url}")String url,
            @Value("${interviewos.public-url}")String publicUrl){this.users=users;this.secret=secret;this.url=url;this.publicUrl=publicUrl;}
    public void run(String...args){if(secret.length()<40||secret.contains("dev-secret")||secret.contains("change-me"))throw new IllegalStateException("Production requires a unique JWT_SECRET of at least 40 characters");
        if(!url.startsWith("jdbc:mysql:"))throw new IllegalStateException("Production requires MySQL datasource");
        if(!publicUrl.startsWith("https://"))throw new IllegalStateException("Production PUBLIC_URL must use HTTPS");
        for(String email:java.util.List.of("candidate@interviewos.dev","recruiter@interviewos.dev"))users.findByEmail(email).ifPresent(u->{u.setEnabled(false);u.setAuthVersion(u.getAuthVersion()+1);users.save(u);});
    }
}
