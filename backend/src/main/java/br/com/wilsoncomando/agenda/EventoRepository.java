package br.com.wilsoncomando.agenda;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import java.time.Instant;
import java.util.UUID;

interface EventoRepository extends JpaRepository<Evento, UUID> {
    Page<Evento> findByInicioGreaterThanEqualAndInicioLessThan(
        Instant de, Instant ate, Pageable pageable
    );

    Page<Evento> findBySituacaoAndInicioGreaterThanEqualAndInicioLessThanEqual(
        Evento.Situacao situacao, Instant de, Instant ate, Pageable pageable
    );
}
