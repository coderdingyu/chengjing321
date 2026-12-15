package com.interviewos.media;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {
    private final CoachVoiceHandler coachVoice;
    private final CoachLiveHandler coachLive;

    public WebSocketConfig(CoachVoiceHandler coachVoice, CoachLiveHandler coachLive) {
        this.coachVoice = coachVoice;
        this.coachLive = coachLive;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        // Same origin in packaged deployment; loopback origins support local Vite preview.
        registry.addHandler(coachLive,"/ws/coach/live").setAllowedOriginPatterns("http://localhost:*","http://127.0.0.1:*");
        registry.addHandler(coachVoice,"/ws/coach/voice").setAllowedOriginPatterns("http://localhost:*","http://127.0.0.1:*");
    }
}
