package com.diggerrick.api.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.diggerrick.api.config.ApiProperties;
import com.diggerrick.api.controller.GlobalApiExceptionHandler;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockHttpServletRequest;

class ErrorTrackingServiceTest {

  @Test
  void remainsDisabledWhenDsnIsBlank() {
    ApiProperties props =
        new ApiProperties(
            "0.1.0",
            List.of("http://localhost:5173"),
            25,
            100,
            new ApiProperties.AuthProperties(false, "", 3600L),
            new ApiProperties.AntiCheatProperties(true),
            new ApiProperties.RateLimitProperties(true, 20, 30, 60));

    ErrorTrackingService service = new ErrorTrackingService("   ", props, new MockEnvironment());
    assertFalse(service.isEnabled());
    service.captureException(new RuntimeException("boom"), Map.of("handler", "test"));
  }

  @Test
  void globalExceptionHandlerReportsUnexpectedErrorsWithoutLeakingDetails() {
    ErrorTrackingService tracking = mock(ErrorTrackingService.class);
    GlobalApiExceptionHandler handler = new GlobalApiExceptionHandler(tracking);
    MockHttpServletRequest request = new MockHttpServletRequest("POST", "/runs");
    RuntimeException boom = new RuntimeException("sensitive internal stack details");

    var response = invokeUnexpected(handler, boom, request);

    assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, response.getStatusCode());
    assertEquals("INTERNAL_ERROR", response.getBody().get("code"));
    assertEquals("Unexpected server error", response.getBody().get("error"));
    verify(tracking).captureException(eq(boom), anyMap());
  }

  private static org.springframework.http.ResponseEntity<Map<String, String>> invokeUnexpected(
      GlobalApiExceptionHandler handler, Exception ex, MockHttpServletRequest req) {
    try {
      var method =
          GlobalApiExceptionHandler.class.getDeclaredMethod(
              "handleUnexpected", Exception.class, jakarta.servlet.http.HttpServletRequest.class);
      method.setAccessible(true);
      @SuppressWarnings("unchecked")
      var res =
          (org.springframework.http.ResponseEntity<Map<String, String>>)
              method.invoke(handler, ex, req);
      return res;
    } catch (Exception reflectionEx) {
      throw new RuntimeException(reflectionEx);
    }
  }
}
