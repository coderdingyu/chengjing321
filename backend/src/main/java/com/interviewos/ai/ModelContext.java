package com.interviewos.ai;

import com.interviewos.identity.AuthUser;
import org.springframework.security.core.context.SecurityContextHolder;
import java.util.function.Supplier;

/** FR-MODEL-02: explicit identity in background work; always restore pooled thread context. */
public final class ModelContext {
    private static final ThreadLocal<String> USER = new ThreadLocal<>();
    private static final ThreadLocal<ModelProfiles.Connection> OVERRIDE = new ThreadLocal<>();
    private ModelContext() {}
    public static String user() {
        if(USER.get()!=null)return USER.get();
        var auth=SecurityContextHolder.getContext().getAuthentication();
        return auth!=null && auth.getPrincipal() instanceof AuthUser u ? u.id():null;
    }
    public static <T> T as(String user,Supplier<T> work) {String old=USER.get();USER.set(user);try{return work.get();}finally{if(old==null)USER.remove();else USER.set(old);}}
    public static <T> T using(ModelProfiles.Connection c,Supplier<T> work) {var old=OVERRIDE.get();OVERRIDE.set(c);try{return work.get();}finally{if(old==null)OVERRIDE.remove();else OVERRIDE.set(old);}}
    static ModelProfiles.Connection override(){return OVERRIDE.get();}
}
