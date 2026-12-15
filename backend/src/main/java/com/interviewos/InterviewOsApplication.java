package com.interviewos;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;

@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
public class InterviewOsApplication {
    public static void main(String[] args) {
        SpringApplication.run(InterviewOsApplication.class, args);
    }
}
