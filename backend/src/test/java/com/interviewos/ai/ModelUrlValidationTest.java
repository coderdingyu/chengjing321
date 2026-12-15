package com.interviewos.ai;

import com.interviewos.common.ApiException;
import org.junit.jupiter.api.Test;
import java.net.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ModelUrlValidationTest {
    final ModelHostResolver resolver=mock(ModelHostResolver.class);
    ModelProfiles profiles(boolean allowLocal) { return new ModelProfiles(null,null,null,allowLocal,resolver); }
    InetAddress address(String value) throws Exception { return InetAddress.getByName(value); }

    @Test void NFR_DEF_01_mixedPublicPrivateAndMetadataDestinationsFailClosed()throws Exception {
        for (String blocked : List.of("127.0.0.1","10.0.0.1","192.168.1.1","172.16.1.2","169.254.169.254","100.100.100.200","0.0.0.0","224.0.0.1","::1","fc00::1","fe80::1")) {
            when(resolver.resolve("model.example")).thenReturn(new InetAddress[]{address("93.184.216.34"),address(blocked)});
            assertEquals("BAD_REQUEST",assertThrows(ApiException.class,()->profiles(true).validateUrl("https://model.example/v1")).getCode(),blocked);
        }
    }

    @Test void NFR_DEF_01_dnsOutageAndEmptyResolutionAreNotReportedAsSyntaxErrors()throws Exception {
        when(resolver.resolve("model.example")).thenThrow(new UnknownHostException("internal details"));
        var error=assertThrows(ApiException.class,()->profiles(false).validateUrl("https://model.example/v1"));
        assertEquals("MODEL_DNS",error.getCode());assertEquals(503,error.getStatus().value());assertFalse(error.getMessage().contains("internal details"));
        when(resolver.resolve("empty.example")).thenReturn(new InetAddress[]{});
        assertEquals("MODEL_DNS",assertThrows(ApiException.class,()->profiles(false).validateUrl("https://empty.example/v1")).getCode());
    }

    @Test void NFR_MODEL_02_localAccessRequiresBothExplicitHostAndLocalMode()throws Exception {
        when(resolver.resolve("127.0.0.1")).thenReturn(new InetAddress[]{address("127.0.0.1")});
        assertEquals("http://127.0.0.1:8081/v1",profiles(true).validateUrl("http://127.0.0.1:8081/v1/"));
        assertThrows(ApiException.class,()->profiles(false).validateUrl("http://127.0.0.1/v1"));
        assertThrows(ApiException.class,()->profiles(false).validateUrl("https://127.0.0.1/v1"));
    }

    @Test void NFR_MODEL_02_invalidUrlsNeverResolveOrAcceptCredentials()throws Exception {
        for (String url : List.of("http://model.example/v1","https://secret@model.example/v1","https://model.example/v1?key=secret","https://model.example/v1#secret","https://model.example/../v1","https://model.example/v1/chat/completions"))
            assertThrows(ApiException.class,()->profiles(false).validateUrl(url));
        verifyNoInteractions(resolver);
    }
}
