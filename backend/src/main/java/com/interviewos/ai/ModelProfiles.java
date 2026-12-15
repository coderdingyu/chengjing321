package com.interviewos.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.common.ApiException;
import com.interviewos.identity.AuthUser;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.net.*;
import java.net.http.*;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;

/** FR-MODEL-01..04: account-scoped compatible providers, model discovery and separate voice routing. */
@Service
public class ModelProfiles {
    // Deliberately no generated toString(): credentials must never reach logs or JSON responses.
    public static final class Connection {
        public final String provider,baseUrl,key,model,format;
        public Connection(String provider,String baseUrl,String key,String model,String format){this.provider=provider;this.baseUrl=baseUrl;this.key=key;this.model=model;this.format=format;}
    }
    public record Input(String name,String provider,String baseUrl,String model,String apiKey,String format){}
    private final JdbcTemplate jdbc;private final ModelSecrets secrets;private final ObjectMapper mapper;private final boolean allowLocal;
    private final ModelHostResolver resolver;
    private final HttpClient client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).followRedirects(HttpClient.Redirect.NEVER).build();
    public ModelProfiles(JdbcTemplate jdbc,ModelSecrets secrets,ObjectMapper mapper,@Value("${interviewos.allow-local-models:false}") boolean allowLocal,ModelHostResolver resolver){this.jdbc=jdbc;this.secrets=secrets;this.mapper=mapper;this.allowLocal=allowLocal;this.resolver=resolver;}
    public List<Map<String,Object>> presets(){return List.of(
        Map.of("id","stepfun","name","阶跃星辰","baseUrl","https://api.stepfun.com/v1","models",List.of("step-5-preview","stepaudio-3-realtime-preview"),"format","schema"),
        Map.of("id","deepseek","name","DeepSeek","baseUrl","https://api.deepseek.com","models",List.of(),"format","json"),
        Map.of("id","qwen","name","通义千问 · 北京","baseUrl","https://dashscope.aliyuncs.com/compatible-mode/v1","models",List.of(),"format","json"),
        Map.of("id","openai","name","OpenAI Realtime","baseUrl","https://api.openai.com/v1","models",List.of("gpt-realtime-2.1","gpt-realtime"),"format","json"),
        Map.of("id","qwen-live","name","千问 Omni Live · 待实测","baseUrl","","models",List.of("qwen3.8-omni-flash-realtime","qwen3.5-omni-plus-realtime","qwen3.5-omni-flash-realtime"),"format","json"),
        Map.of("id","custom","name","自定义兼容接口","baseUrl","","models",List.of(),"format","json"));}
    public Map<String,Object> list(AuthUser u){var routes=new LinkedHashMap<String,String>();jdbc.queryForList("SELECT purpose,profile_id FROM model_routes WHERE user_id=?",u.id()).forEach(r->routes.put((String)r.get("purpose"),(String)r.get("profile_id")));return Map.of("profiles",jdbc.queryForList("SELECT id,name,provider,base_url AS baseUrl,model,format_mode AS format FROM model_profiles WHERE user_id=? ORDER BY created_at",u.id()).stream().map(this::publicRow).toList(),"routes",routes,"presets",presets(),"allowLocal",allowLocal);}
    private Map<String,Object> publicRow(Map<String,Object> row){var out=new LinkedHashMap<String,Object>();for(String k:List.of("id","name","provider","model","format"))out.put(k,row.get(k));out.put("baseUrl",row.getOrDefault("baseUrl",row.get("baseurl")));out.put("hasKey",true);out.put("liveSupported",LiveProtocol.supports((String)out.get("provider"),(String)out.get("baseUrl"),(String)out.get("model")));return out;}
    private Map<String,Object> owned(String user,String id){var rows=jdbc.queryForList("SELECT * FROM model_profiles WHERE id=? AND user_id=?",id,user);if(rows.isEmpty())throw ApiException.notFound("模型配置不存在");return rows.get(0);}
    private String binding(String user,String id,String base){return user+"|"+id+"|"+base;}
    @Transactional public Map<String,Object> save(AuthUser u,String id,Input req){
        if(req.name()==null||req.name().isBlank()||req.name().length()>80||req.model()==null||!req.model().matches("[A-Za-z0-9_./:@+~-]{1,160}"))throw ApiException.badRequest("请填写配置名称和有效的模型 ID");
        if(req.provider()==null||!Set.of("stepfun","deepseek","qwen","openai","qwen-live","custom").contains(req.provider()))throw ApiException.badRequest("请选择供应商");
        String base=validateUrl(req.baseUrl());String format=req.format()==null?"json":req.format();
        if(!Set.of("json","schema","prompt").contains(format))throw ApiException.badRequest("不支持的输出格式");
        var old=id==null?null:owned(u.id(),id);if(id==null)id=UUID.randomUUID().toString();
        String key=req.apiKey()==null?"":req.apiKey().trim();
        if(key.isBlank()&&old!=null){if(!base.equals(old.get("base_url"))||!req.provider().equals(old.get("provider")))throw ApiException.badRequest("地址或供应商改变后，请重新填写 API Key");key=secrets.open((String)old.get("secret_cipher"),binding(u.id(),id,base));}
        if(key.isBlank()||key.length()>4096||key.chars().anyMatch(c->c<33||c>126))throw ApiException.badRequest("请填写有效的 API Key（本地免鉴权服务可填 local）");
        String cipher=secrets.seal(key,binding(u.id(),id,base));
        if(old==null){Integer count=jdbc.queryForObject("SELECT COUNT(*) FROM model_profiles WHERE user_id=?",Integer.class,u.id());if(count!=null&&count>=20)throw ApiException.badRequest("最多保存20个模型配置");jdbc.update("INSERT INTO model_profiles(id,user_id,name,provider,base_url,model,secret_cipher,format_mode,created_at) VALUES(?,?,?,?,?,?,?,?,?)",id,u.id(),req.name().trim(),req.provider(),base,req.model(),cipher,format,Timestamp.from(Instant.now()));}
        else {for(var route:jdbc.queryForList("SELECT purpose FROM model_routes WHERE user_id=? AND profile_id=?",u.id(),id)){String purpose=(String)route.get("purpose");if("voice".equals(purpose)&&(!"stepfun".equals(req.provider())||!"https://api.stepfun.com/v1".equals(base)))throw ApiException.badRequest("请先取消这套配置的语音用途，再更换供应商或地址");validatePurpose(purpose,req.provider(),base,req.model());}jdbc.update("UPDATE model_profiles SET name=?,provider=?,base_url=?,model=?,secret_cipher=?,format_mode=? WHERE id=? AND user_id=?",req.name().trim(),req.provider(),base,req.model(),cipher,format,id,u.id());}
        return Map.of("id",id,"saved",true);
    }
    @Transactional public void delete(AuthUser u,String id){owned(u.id(),id);jdbc.update("DELETE FROM model_routes WHERE user_id=? AND profile_id=?",u.id(),id);jdbc.update("DELETE FROM model_profiles WHERE user_id=? AND id=?",u.id(),id);}
    @Transactional public void route(AuthUser u,String purpose,String id){
        if(!Set.of("grading","dialogue","voice","live").contains(purpose))throw ApiException.badRequest("用途无效");
        if(id!=null&&!id.isBlank()){var r=owned(u.id(),id);validatePurpose(purpose,(String)r.get("provider"),(String)r.get("base_url"),(String)r.get("model"));if("voice".equals(purpose)&&!("stepfun".equals(r.get("provider"))&&"https://api.stepfun.com/v1".equals(r.get("base_url"))))throw ApiException.badRequest("语音服务目前支持阶跃中国站，请选择对应配置");}
        jdbc.update("DELETE FROM model_routes WHERE user_id=? AND purpose=?",u.id(),purpose);
        if(id!=null&&!id.isBlank())jdbc.update("INSERT INTO model_routes(user_id,purpose,profile_id) VALUES(?,?,?)",u.id(),purpose,id);
    }
    private void validatePurpose(String purpose,String provider,String base,String model){
        if("live".equals(purpose))LiveProtocol.resolve(provider,base,model);
        if(Set.of("grading","dialogue").contains(purpose)&&(model.toLowerCase(Locale.ROOT).contains("realtime")||"qwen-live".equals(provider)))throw ApiException.badRequest("实时语音模型只能分配给 Live，面试对话和评分请选择文本模型");
    }
    public Connection resolve(String user,String purpose){if(user==null)return null;var rows=jdbc.queryForList("SELECT profile_id FROM model_routes WHERE user_id=? AND purpose=?",user,purpose);return rows.isEmpty()?null:connection(user,(String)rows.get(0).get("profile_id"));}
    public Connection connection(String user,String id){var r=owned(user,id);String base=(String)r.get("base_url");return new Connection((String)r.get("provider"),base,secrets.open((String)r.get("secret_cipher"),binding(user,id,base)),(String)r.get("model"),(String)r.get("format_mode"));}
    public List<String> models(AuthUser u,String id){var c=connection(u.id(),id);return discover(c);}
    public List<String> discover(Connection c){if("qwen-live".equals(c.provider))throw ApiException.badRequest("千问实时接口不提供此模型列表，请使用预置模型 ID，并确认账号已开通权限");try{
        String base=validateUrl(c.baseUrl);var response=client.send(HttpRequest.newBuilder(URI.create(base+"/models")).timeout(Duration.ofSeconds(18)).header("Authorization","Bearer "+c.key).GET().build(),HttpResponse.BodyHandlers.ofInputStream());
        try(var body=response.body()){if(response.statusCode()!=200)throw ApiException.badRequest("模型列表读取失败（HTTP "+response.statusCode()+"）。可手动填写模型 ID，并进行连接检测。");byte[] bytes=body.readNBytes(500001);if(bytes.length>500000)throw ApiException.badRequest("模型列表过大，请手动填写模型 ID");var data=mapper.readTree(bytes).path("data");var models=new TreeSet<String>();if(data.isArray())for(var model:data){String value=model.path("id").asText();if(value.matches("[A-Za-z0-9_./:@+~-]{1,160}"))models.add(value);}if(models.isEmpty())throw ApiException.badRequest("此接口未返回模型列表，请手动填写模型 ID");return models.stream().limit(500).toList();}
    }catch(ApiException e){throw e;}catch(InterruptedException e){Thread.currentThread().interrupt();throw ApiException.badRequest("读取已中断");}catch(Exception e){throw ApiException.badRequest("无法读取模型列表，请检查地址和密钥，或手动填写模型 ID");}}
    /** NFR-MODEL-02: no credentials in URLs or redirects; local endpoints only with explicit server setting. */
    public String validateUrl(String value){try{
        if(value==null||value.length()>500)throw new IllegalArgumentException();URI uri=URI.create(value.trim().replaceAll("/+$",""));String host=uri.getHost();
        if(host==null||uri.getUserInfo()!=null||uri.getQuery()!=null||uri.getFragment()!=null||uri.getPath().contains("..")||uri.getPath().endsWith("/chat/completions"))throw new IllegalArgumentException();
        boolean local=Set.of("localhost","127.0.0.1","[::1]").contains(host.toLowerCase(Locale.ROOT));
        if(!"https".equals(uri.getScheme())&&!("http".equals(uri.getScheme())&&local&&allowLocal))throw new IllegalArgumentException();
        var addresses=resolver.resolve(host);
        if(addresses.length==0)throw new UnknownHostException();
        for(InetAddress a:addresses){if(a.isAnyLocalAddress()||a.isMulticastAddress()||a.isLinkLocalAddress()||a.isSiteLocalAddress()||(a.getAddress().length==16&&(a.getAddress()[0]&0xfe)==0xfc)||(a.getAddress().length==4&&(a.getAddress()[0]&255)==100&&((a.getAddress()[1]&255)&192)==64))throw new IllegalArgumentException();if(a.isLoopbackAddress()&&!(local&&allowLocal))throw new IllegalArgumentException();}
        return uri.toASCIIString();
    }catch(UnknownHostException e){throw new ApiException("MODEL_DNS","暂时无法解析模型站点域名，请检查网络或 DNS 后重试；这不代表地址格式错误",org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE);
    }catch(Exception e){throw ApiException.badRequest("填写 HTTPS 接口根地址，不含 /chat/completions、查询参数或凭证。本机服务需在本地部署模式下使用 localhost / 127.0.0.1。");}}
}
