package com.interviewos.ai;
import java.util.Map;
import java.util.function.Consumer;

/** FR-VOICE-01: provider credentials and streaming protocols stay behind the AI port. */
public interface VoicePort {
    interface Channel extends AutoCloseable { void audio(String base64); void commit(); void close(); }
    boolean configured();
    Channel recognize(Consumer<Map<String,Object>> events);
    AutoCloseable speak(String text,Consumer<Map<String,Object>> events);
    default AutoCloseable speak(String text,String selectedVoice,Consumer<Map<String,Object>> events){return speak(text,events);}
}
