package com.interviewos.audit;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.common.Ids;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/** FR-AU-01 */
@Service
public class AuditService {
    private final AuditLogRepository repo;
    private final ObjectMapper mapper;

    public AuditService(AuditLogRepository repo, ObjectMapper mapper) {
        this.repo = repo;
        this.mapper = mapper;
    }

    public void record(String actorId, String action, String targetType, String targetId, Map<String, ?> detail) {
        AuditLog log = new AuditLog();
        log.setId(Ids.newId());
        log.setActorId(actorId);
        log.setAction(action);
        log.setTargetType(targetType);
        log.setTargetId(targetId);
        log.setCreatedAt(Instant.now());
        try {
            log.setDetailJson(detail == null ? "{}" : mapper.writeValueAsString(detail));
        } catch (JsonProcessingException e) {
            log.setDetailJson("{}");
        }
        repo.save(log);
    }

    public List<AuditLog> forTarget(String type, String id) {
        return repo.findByTargetTypeAndTargetIdOrderByCreatedAtDesc(type, id);
    }
}
