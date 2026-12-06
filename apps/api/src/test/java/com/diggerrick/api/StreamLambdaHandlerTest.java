package com.diggerrick.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import com.amazonaws.serverless.proxy.model.HttpApiV2ProxyRequest;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

class StreamLambdaHandlerTest {

  @Test
  void eventBridgeKeepWarmPayloadDeserializesAsHttpApiV2HealthRequest() throws Exception {
    String keepWarmJson =
        """
        {
          "version": "2.0",
          "routeKey": "GET /health",
          "rawPath": "/health",
          "rawQueryString": "",
          "headers": {
            "accept": "application/json"
          },
          "requestContext": {
            "http": {
              "method": "GET",
              "path": "/health",
              "protocol": "HTTP/1.1",
              "sourceIp": "127.0.0.1",
              "userAgent": "aws-eventbridge-keepwarm"
            },
            "stage": "$default"
          },
          "isBase64Encoded": false
        }
        """;

    HttpApiV2ProxyRequest parsed =
        new ObjectMapper().readValue(keepWarmJson, HttpApiV2ProxyRequest.class);
    assertEquals("/health", parsed.getRawPath());
    assertEquals("GET", parsed.getRequestContext().getHttp().getMethod());
    assertFalse(parsed.isBase64Encoded());
  }
}
