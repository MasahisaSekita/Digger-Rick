package com.diggerrick.api;

import com.amazonaws.serverless.exceptions.ContainerInitializationException;
import com.amazonaws.serverless.proxy.model.AwsProxyResponse;
import com.amazonaws.serverless.proxy.model.HttpApiV2ProxyRequest;
import com.amazonaws.serverless.proxy.spring.SpringBootLambdaContainerHandler;
import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestStreamHandler;
import io.sentry.Sentry;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * AWS Lambda entrypoint for API Gateway HTTP API (v2) events.
 * Activates the "aws" Spring profile when running on Lambda if no profile is explicitly set.
 */
public class StreamLambdaHandler implements RequestStreamHandler {
  private static final SpringBootLambdaContainerHandler<HttpApiV2ProxyRequest, AwsProxyResponse>
      handler;

  static {
    if (System.getProperty("spring.profiles.active") == null
        && System.getenv("SPRING_PROFILES_ACTIVE") == null) {
      System.setProperty("spring.profiles.active", "aws");
    }
    try {
      handler = SpringBootLambdaContainerHandler.getHttpApiV2ProxyHandler(DiggerApiApplication.class);
    } catch (ContainerInitializationException ex) {
      throw new RuntimeException("Could not initialize Spring Boot Lambda application", ex);
    }
  }

  @Override
  public void handleRequest(InputStream input, OutputStream output, Context context)
      throws IOException {
    try {
      handler.proxyStream(input, output, context);
    } catch (Throwable ex) {
      if (Sentry.isEnabled()) {
        Sentry.captureException(ex);
      }
      throw ex;
    } finally {
      if (Sentry.isEnabled()) {
        Sentry.flush(1500);
      }
    }
  }
}
