package com.interviewos.media;

/** FR-DIGITAL-01: native interjections require opt-in, minimum speech and a bounded budget. */
public final class InterviewerTurnPolicy {
    private boolean enabled,talking;private long since,last=Long.MIN_VALUE/2;private int count;
    public synchronized void enable(boolean value){enabled=value;}
    public synchronized void speechStarted(long now){if(!talking){talking=true;since=now;}}
    public synchronized void speechStopped(){talking=false;}
    public synchronized boolean talking(){return talking;}
    public synchronized void defer(long now){last=now;}
    public synchronized boolean permit(long now){if(!talking)return true;if(!enabled||now-since<15000||now-last<60000||count>=2)return false;count++;last=now;return true;}
}
