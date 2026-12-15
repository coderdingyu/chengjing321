package com.interviewos.bootstrap;

import com.interviewos.identity.AuthService;
import com.interviewos.identity.UserRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

import java.util.Set;

@Component
@org.springframework.context.annotation.Profile("!prod & !local")
public class DataInitializer implements CommandLineRunner {
    private final UserRepository users;
    private final AuthService auth;

    public DataInitializer(UserRepository users, AuthService auth) {
        this.users = users;
        this.auth = auth;
    }

    @Override
    public void run(String... args) {
        if (users.findByEmail("candidate@interviewos.dev").isEmpty()) {
            auth.register("candidate@interviewos.dev", "Candidate123!", "林澄", Set.of("CANDIDATE"));
        }
    }
}
