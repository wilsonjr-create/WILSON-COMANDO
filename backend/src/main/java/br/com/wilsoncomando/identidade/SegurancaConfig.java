package br.com.wilsoncomando.identidade;

import br.com.wilsoncomando.auditoria.AuditoriaAcessoService;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
@EnableWebSecurity
class SegurancaConfig {

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    UserDetailsService userDetailsService(UsuarioService usuarios) {
        return usuarios::carregar;
    }

    @Bean
    LimiteLogin limiteLogin() { return new LimiteLogin(); }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, LimiteLogin limite, AuditoriaAcessoService auditoria) throws Exception {
        http
            .authorizeHttpRequests(auth -> auth
                .requestMatchers(HttpMethod.GET, "/actuator/health", "/api/v1/auth/csrf").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/v1/auth/login").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/v1/auth/me").authenticated()
                .requestMatchers(HttpMethod.GET, "/api/v1/auditoria", "/api/v1/auditoria/acessos").hasRole("COMANDANTE")
                .requestMatchers("/api/v1/eventos", "/api/v1/eventos/**",
                    "/api/v1/pautas", "/api/v1/pautas/**",
                    "/api/v1/militares", "/api/v1/militares/**",
                    "/api/v1/escalas", "/api/v1/escalas/**",
                    "/api/v1/pedagogico", "/api/v1/pedagogico/**",
                    "/api/v1/assistente/proposta-evento").hasRole("COMANDANTE")
                .anyRequest().denyAll()
            )
            .csrf(Customizer.withDefaults())
            .addFilterBefore(new CredenciaisFilter(limite, auditoria), UsernamePasswordAuthenticationFilter.class)
            .requestCache(cache -> cache.disable())
            .sessionManagement(session -> session
                .sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED)
                .sessionFixation(fixation -> fixation.changeSessionId()))
            .formLogin(form -> form
                .loginPage("/api/v1/auth/login")
                .loginProcessingUrl("/api/v1/auth/login")
                .successHandler((request, response, authentication) -> {
                    auditoria.registrar(AuditoriaAcessoService.Tipo.LOGIN_SUCESSO, authentication.getName());
                    response.setStatus(HttpServletResponse.SC_NO_CONTENT);
                })
                .failureHandler((request, response, exception) -> {
                    auditoria.registrar(AuditoriaAcessoService.Tipo.LOGIN_FALHA, null);
                    response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                })
            )
            .logout(logout -> logout
                .logoutUrl("/api/v1/auth/logout")
                .invalidateHttpSession(true)
                .clearAuthentication(true)
                .deleteCookies("WCSESSION")
                .logoutSuccessHandler((request, response, authentication) -> {
                    if (authentication != null && authentication.isAuthenticated()
                            && !(authentication instanceof AnonymousAuthenticationToken)) {
                        auditoria.registrar(AuditoriaAcessoService.Tipo.LOGOUT, authentication.getName());
                    }
                    response.setStatus(HttpServletResponse.SC_NO_CONTENT);
                })
            )
            .exceptionHandling(errors -> errors
                .authenticationEntryPoint((request, response, exception) ->
                    response.setStatus(HttpServletResponse.SC_UNAUTHORIZED))
                .accessDeniedHandler((request, response, exception) ->
                    response.setStatus(HttpServletResponse.SC_FORBIDDEN))
            );
        return http.build();
    }
}
