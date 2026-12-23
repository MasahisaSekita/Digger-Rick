package com.diggerrick.api.controller;

import com.diggerrick.api.service.ErrorTrackingService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/** Ensures unmatched routes, wrong HTTP methods, and unhandled errors return structured JSON. */
@RestControllerAdvice
public class GlobalApiExceptionHandler {
  private static final Logger log = LoggerFactory.getLogger(GlobalApiExceptionHandler.class);

  private final ErrorTrackingService errorTracking;

  public GlobalApiExceptionHandler() {
    this(new ErrorTrackingService());
  }

  @Autowired
  public GlobalApiExceptionHandler(ErrorTrackingService errorTracking) {
    this.errorTracking = errorTracking;
  }

  @ExceptionHandler(NoResourceFoundException.class)
  ResponseEntity<Map<String, String>> handleNotFound() {
    return ResponseEntity.status(HttpStatus.NOT_FOUND)
        .body(Map.of("code", "NOT_FOUND", "error", "Endpoint not found"));
  }

  @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
  ResponseEntity<Map<String, String>> handleMethodNotAllowed(
      HttpRequestMethodNotSupportedException ex) {
    return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED)
        .body(Map.of("code", "METHOD_NOT_ALLOWED", "error", "HTTP method not supported"));
  }

  @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
  ResponseEntity<Map<String, String>> handleUnsupportedMediaType(
      HttpMediaTypeNotSupportedException ex) {
    return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE)
        .body(
            Map.of(
                "code", "UNSUPPORTED_MEDIA_TYPE", "error", "Content-Type must be application/json"));
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<Map<String, String>> handleUnexpected(Exception ex, HttpServletRequest request) {
    String method = request != null ? request.getMethod() : "UNKNOWN";
    String path = request != null ? request.getRequestURI() : "unknown";
    log.error("Unhandled server error on {} {}", method, path, ex);
    errorTracking.captureException(
        ex, Map.of("handler", "global", "method", method, "path", path));
    return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
        .body(Map.of("code", "INTERNAL_ERROR", "error", "Unexpected server error"));
  }
}
