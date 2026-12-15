package com.interviewos.coaching;

import com.interviewos.common.ApiException;
import com.interviewos.identity.AuthUser;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;

/** FR-DEF-03: owner-scoped SQL pagination, with summaries only and separately versioned statistics. */
@Service
@Transactional(readOnly = true)
public class TrainingHistoryService {
    private final JdbcTemplate jdbc;
    public TrainingHistoryService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public Map<String,Object> history(AuthUser user, int page, int size, String kind, String status, String q) {
        if (page < 0 || size < 1 || size > 100) throw ApiException.badRequest("页码从0开始，每页需为1至100条");
        kind = normalize(kind); status = normalize(status); q = Objects.toString(q,"").trim();
        if (!kind.isEmpty() && !TrainingSummary.KINDS.contains(kind)) throw ApiException.badRequest("训练类型无效");
        if (!status.isEmpty() && !Set.of("ACTIVE","PAUSED","COMPLETED").contains(status)) throw ApiException.badRequest("训练状态无效");
        if (q.length() > 120) throw ApiException.badRequest("搜索词最多120字");
        String where = " WHERE user_id=? AND kind IN ('PRACTICE','SIMULATION','IMMERSIVE')";
        var args = new ArrayList<Object>(); args.add(user.id());
        if (!kind.isEmpty()) { where += " AND kind=?"; args.add(kind); }
        if (!status.isEmpty()) { where += " AND activity_status=?"; args.add(status); }
        if (!q.isEmpty()) {
            where += " AND (LOWER(activity_title) LIKE ? ESCAPE '!' OR LOWER(activity_role) LIKE ? ESCAPE '!')";
            String pattern = "%" + q.toLowerCase(Locale.ROOT).replace("!","!!").replace("%","!%").replace("_","!_") + "%";
            args.add(pattern); args.add(pattern);
        }
        long total = Objects.requireNonNull(jdbc.queryForObject("SELECT COUNT(*) FROM coach_documents" + where,Long.class,args.toArray()));
        long offset = (long)page * size; args.add(size); args.add(offset);
        var items = jdbc.query("SELECT id,kind,activity_title,activity_role,activity_status,activity_rubric,answer_count,assessed_count,pending_grade_count,failed_grade_count,created_at,updated_at FROM coach_documents" + where + " ORDER BY updated_at DESC,id DESC LIMIT ? OFFSET ?",(rs,row) -> {
            var item = new LinkedHashMap<String,Object>();
            String id = rs.getString("id"), type = rs.getString("kind");
            item.put("id",id); item.put("kind",type); item.put("title",rs.getString("activity_title")); item.put("role",rs.getString("activity_role"));
            item.put("status",rs.getString("activity_status")); item.put("rubricVersion",rs.getString("activity_rubric"));
            item.put("answerCount",rs.getInt("answer_count")); item.put("assessedCount",rs.getInt("assessed_count"));
            item.put("pendingGradeCount",rs.getInt("pending_grade_count")); item.put("failedGradeCount",rs.getInt("failed_grade_count"));
            item.put("createdAt",rs.getTimestamp("created_at").toInstant()); item.put("updatedAt",rs.getTimestamp("updated_at").toInstant());
            item.put("sourceUrl",("IMMERSIVE".equals(type) ? "/immersive/" : "SIMULATION".equals(type) ? "/simulation/" : "ACTIVE".equals(item.get("status")) ? "/practice/" : "/review/") + id);
            return item;
        },args.toArray());
        return Map.of("items",items,"page",page,"size",size,"total",total,"hasMore",offset + items.size() < total);
    }

    public Map<String,Object> statistics(AuthUser user) {
        var groups = jdbc.query("SELECT kind,activity_rubric,COUNT(*) AS sessions,SUM(CASE WHEN activity_status='COMPLETED' THEN 1 ELSE 0 END) AS completed,SUM(answer_count) AS answers,SUM(assessed_count) AS assessed,SUM(pending_grade_count) AS pending,SUM(failed_grade_count) AS failed FROM coach_documents WHERE user_id=? AND kind IN ('PRACTICE','SIMULATION','IMMERSIVE') GROUP BY kind,activity_rubric ORDER BY kind,activity_rubric",(rs,row) -> {
            var group = new LinkedHashMap<String,Object>(); group.put("kind",rs.getString("kind")); group.put("rubricVersion",rs.getString("activity_rubric"));
            for (String key : List.of("sessions","completed","answers","assessed","pending","failed")) group.put(key,rs.getLong(key));
            return group;
        },user.id());
        var totals = new LinkedHashMap<String,Object>();
        for (String key : List.of("sessions","completed","answers","assessed","pending","failed"))
            totals.put(key,groups.stream().mapToLong(g -> ((Number)g.get(key)).longValue()).sum());
        return Map.of("totals",totals,"groups",groups,"scorePolicy","不同量表分别统计；已评价仅表示有原文证据，不等于全部维度已覆盖或能力达标。");
    }

    private static String normalize(String value) { return Objects.toString(value,"").trim().toUpperCase(Locale.ROOT); }
}
