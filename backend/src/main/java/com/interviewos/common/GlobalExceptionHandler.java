package com.interviewos.common;

import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authorization.AuthorizationDeniedException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(org.springframework.dao.OptimisticLockingFailureException.class)
    public ResponseEntity<ApiResponse<Void>> handleConflict(Exception ex) {
        return ResponseEntity.status(409).body(ApiResponse.fail("CONFLICT", "记录已在另一个请求中更新，请刷新后重试"));
    }

    @ExceptionHandler(ApiException.class)
    public ResponseEntity<ApiResponse<Void>> handleApi(ApiException ex) {
        return ResponseEntity.status(ex.getStatus()).body(ApiResponse.fail(ex.getCode(), ex.getMessage()));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiResponse<Void>> handleValid(MethodArgumentNotValidException ex) {
        FieldError field = ex.getBindingResult().getFieldError();
        String msg = field == null ? "参数无效" : field.getDefaultMessage();
        return ResponseEntity.badRequest().body(ApiResponse.fail("VALIDATION", msg));
    }

    /** FR-ID-02：方法级 @PreAuthorize 拒绝不得落成 500。 */
    @ExceptionHandler({AuthorizationDeniedException.class, AccessDeniedException.class})
    public ResponseEntity<ApiResponse<Void>> handleDenied(Exception ex) {
        return ResponseEntity.status(403).body(ApiResponse.fail("FORBIDDEN", "无权访问"));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Void>> handleOther(Exception ex) {
        ex.printStackTrace();
        return ResponseEntity.internalServerError().body(ApiResponse.fail("INTERNAL", "服务暂时未能完成请求，请保留内容后重试"));
    }

    @ExceptionHandler(org.springframework.http.converter.HttpMessageNotReadableException.class)
    public ResponseEntity<ApiResponse<Void>> handleMalformed(Exception ex) {
        return ResponseEntity.badRequest().body(ApiResponse.fail("BAD_REQUEST", "请求内容格式不正确"));
    }

    /** FR-DEF-03: malformed pagination/filter values are client errors, not server failures. */
    @ExceptionHandler({org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class,
            org.springframework.web.bind.MissingServletRequestParameterException.class})
    public ResponseEntity<ApiResponse<Void>> handleQuery(Exception ex) {
        return ResponseEntity.badRequest().body(ApiResponse.fail("BAD_REQUEST", "查询参数格式不正确，请检查页码和筛选条件"));
    }
}
