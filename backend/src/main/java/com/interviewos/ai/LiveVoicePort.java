package com.interviewos.ai;
import java.util.Map;
import java.util.function.Consumer;

/** FR-LIVE-01: native speech-to-speech behind a provider port, separate from ASR/TTS. */
public interface LiveVoicePort {
    interface Channel extends AutoCloseable {
        void audio(String base64);
        void interrupt(String itemId,int playedMs);
        void mute(boolean muted);
        void close();
    }
    Map<String,Object> status();
    Channel connect(String instructions,String voice,Consumer<Map<String,Object>> events);
}
