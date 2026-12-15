package com.interviewos.coaching;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import java.sql.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class TrainingMigrationTest {
    @Test void FR_DEF_03_oldDataBackfillsAcrossBatchesWithoutRewritingHistory() throws Exception {
        String url="jdbc:h2:mem:migration-"+UUID.randomUUID()+";MODE=MYSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1";
        Flyway.configure().dataSource(url,"sa","").target("5").load().migrate();
        String payload=new ObjectMapper().writeValueAsString(Map.of("title","历史三轮","role","后端工程师","status","COMPLETED","rubricVersion","interview-six-v1.0","resume","真实原文保持不动","answers",List.of(Map.of("text","我核对日志","gradeStatus","COMPLETED","feedback",Map.of("source","MODEL","rubricVersion","interview-six-v1.0","dimensions",List.of(Map.of("key","reasoning","score",3,"quote","我核对日志")))))));
        try(var connection=DriverManager.getConnection(url,"sa","");var statement=connection.createStatement()) {
            statement.executeUpdate("INSERT INTO users(id,email,password_hash,display_name,created_at) VALUES('old-owner','old@test.dev','hash','历史用户','2026-09-01 08:00:00')");
            try(var insert=connection.prepareStatement("INSERT INTO coach_documents(id,user_id,kind,payload,version,created_at,updated_at) VALUES(?,'old-owner','IMMERSIVE',?,7,'2026-09-01 08:00:00','2026-09-02 08:00:00')")) {
                for(int i=0;i<111;i++){insert.setString(1,String.format("old-%03d",i));insert.setString(2,payload);insert.addBatch();}insert.executeBatch();
            }
            var flyway=Flyway.configure().dataSource(url,"sa","").load();assertEquals(3,flyway.migrate().migrationsExecuted);assertEquals(0,flyway.migrate().migrationsExecuted);
            try(var rows=statement.executeQuery("SELECT * FROM coach_documents ORDER BY id")) {
                int count=0;while(rows.next()) {count++;assertEquals(payload,rows.getString("payload"));assertEquals(7,rows.getLong("version"));assertEquals("历史三轮",rows.getString("activity_title"));assertEquals("interview-six-v1.0",rows.getString("activity_rubric"));assertEquals(1,rows.getInt("assessed_count"));assertEquals(1,rows.getInt("answer_count"));assertEquals(Timestamp.valueOf("2026-09-02 08:00:00"),rows.getTimestamp("updated_at"));}assertEquals(111,count);
            }
        }
    }
}
