package com.interviewos.ai;

import org.springframework.stereotype.Component;
import java.net.InetAddress;
import java.net.UnknownHostException;

/** NFR-DEF-01: injectable DNS boundary; production still checks every resolved address. */
@Component
public class ModelHostResolver {
    public InetAddress[] resolve(String host) throws UnknownHostException { return InetAddress.getAllByName(host); }
}
