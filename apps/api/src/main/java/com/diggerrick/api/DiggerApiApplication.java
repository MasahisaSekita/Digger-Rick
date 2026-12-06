package com.diggerrick.api;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class DiggerApiApplication {

  public static void main(String[] args) {
    SpringApplication.run(DiggerApiApplication.class, args);
  }
}
