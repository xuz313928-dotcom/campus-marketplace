package com.campus.marketplace.service.algorithm;
import org.springframework.stereotype.Component;
import java.net.*;
import java.util.*;
import java.util.function.Function;
@Component
public class ModelEndpointPolicy {
    private final Function<String,InetAddress[]> resolver;
    public ModelEndpointPolicy(){this(host->{try{return InetAddress.getAllByName(host);}catch(UnknownHostException ex){return new InetAddress[0];}});}
    ModelEndpointPolicy(Function<String,InetAddress[]> resolver){this.resolver=resolver;}
    public static boolean validSyntax(String value){
        if(value==null||value.isBlank())return false;
        try{
            URI u=URI.create(value);
            return "https".equalsIgnoreCase(u.getScheme())&&u.getHost()!=null&&u.getUserInfo()==null
                &&u.getFragment()==null&&u.getRawQuery()==null&&(u.getPort()==-1||u.getPort()==443)
                &&u.getPath()!=null&&!u.getPath().isBlank()&&!u.getPath().equals("/");
        }catch(IllegalArgumentException ex){return false;}
    }
    public boolean permits(String endpoint){
        if(!validSyntax(endpoint))return false;
        String host=URI.create(endpoint).getHost().toLowerCase(Locale.ROOT);
        if(host.equals("localhost")||host.endsWith(".localhost")||host.endsWith(".local")||host.endsWith(".internal"))return false;
        InetAddress[] addresses=resolver.apply(host);
        return addresses!=null&&addresses.length>0&&Arrays.stream(addresses).allMatch(ModelEndpointPolicy::publicAddress);
    }
    static boolean publicAddress(InetAddress address){
        if(address.isAnyLocalAddress()||address.isLoopbackAddress()||address.isLinkLocalAddress()||address.isSiteLocalAddress()||address.isMulticastAddress())return false;
        byte[] b=address.getAddress();
        if(b.length==4){
            int a=b[0]&255,c=b[1]&255;
            return a!=0&&a!=10&&a!=127&&a<224&&!(a==100&&c>=64&&c<=127)
                &&!(a==169&&c==254)&&!(a==172&&c>=16&&c<=31)&&!(a==192&&c==168)
                &&!(a==198&&(c==18||c==19));
        }
        // IPv6只接受全局单播2000::/3，拒绝ULA、链路本地、隧道/映射私网等。
        return b.length==16&&(b[0]&0xe0)==0x20&&!((b[0]&255)==0x20&&(b[1]&255)==0x02);
    }
}
