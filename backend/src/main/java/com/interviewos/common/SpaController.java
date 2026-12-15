package com.interviewos.common;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/** FR-DEP-01: serve the built React application from the same local/server origin. */
@Controller
public class SpaController {
    @GetMapping({"/","/login","/map","/scenarios","/stories","/growth","/history","/rehearsal","/settings","/account","/account-action","/calibration","/simulation","/simulation/{id}","/immersive","/immersive/{id}","/practice/{id}","/review/{id}"})
    public String index(){return "forward:/index.html";}
}
