package com.interviewos.coaching;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.common.ApiException;
import com.interviewos.identity.AuthUser;
import org.springframework.stereotype.Component;
import java.time.Instant;
import java.util.*;

/** FR-SIM-01: durable, owner-scoped aggregate access shared by simulation and calibration. */
@Component
public class CoachStore {
    private final CoachRepository repo; private final ObjectMapper mapper;
    public CoachStore(CoachRepository repo,ObjectMapper mapper){this.repo=repo;this.mapper=mapper;}
    public CoachDocument owned(AuthUser u,String id,String kind){
        var doc=repo.findById(id==null?"":id).orElseThrow(()->ApiException.notFound("记录不存在"));
        if(!u.id().equals(doc.getUserId())) throw ApiException.forbidden("无权访问这条记录");
        if(!kind.equals(doc.getKind())) throw ApiException.notFound("记录类型不匹配"); return doc;
    }
    public Map<String,Object> read(CoachDocument doc){try{return mapper.readValue(doc.getPayload(),new TypeReference<LinkedHashMap<String,Object>>(){});}catch(Exception e){throw new IllegalStateException(e);}}
    public Map<String,Object> view(CoachDocument doc){var m=read(doc);m.put("id",doc.getId());m.put("createdAt",doc.getCreatedAt());m.put("updatedAt",doc.getUpdatedAt());m.put("version",doc.getVersion());return m;}
    public CoachDocument create(AuthUser u,String kind,Map<String,Object> data){var d=new CoachDocument();d.setId(UUID.randomUUID().toString());d.setUserId(u.id());d.setKind(kind);d.setCreatedAt(Instant.now());save(d,data);return d;}
    public void save(CoachDocument d,Map<String,Object> data){try{d.setPayload(mapper.writeValueAsString(data));}catch(Exception e){throw new IllegalStateException(e);}TrainingSummary.from(d.getKind(),data).apply(d);d.setUpdatedAt(Instant.now());repo.saveAndFlush(d);}
    public List<Map<String,Object>> list(AuthUser u,String kind){return repo.findByUserIdAndKindOrderByUpdatedAtDesc(u.id(),kind).stream().map(this::view).toList();}
    @SuppressWarnings("unchecked") public static Map<String,Object> obj(Object o){return o instanceof Map?(Map<String,Object>)o:new LinkedHashMap<>();}
    @SuppressWarnings("unchecked") public static List<Map<String,Object>> rows(Map<String,Object> m,String key){return m.get(key) instanceof List?(List<Map<String,Object>>)m.get(key):new ArrayList<>();}
    public static String str(Map<String,Object> m,String key){return Objects.toString(m.get(key),"");}
    public static int num(Object o){return o instanceof Number n?n.intValue():0;}
}
