package run.runnable.numfeelservice.service;

import io.r2dbc.spi.Row;
import io.r2dbc.spi.RowMetadata;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.r2dbc.core.RowsFetchSpec;
import org.springframework.transaction.reactive.TransactionalOperator;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;
import run.runnable.numfeelservice.web.ApiException;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.BiFunction;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CounterServiceTest {

    @Mock
    private DatabaseClient databaseClient;

    @Mock
    private TransactionalOperator transactionalOperator;

    private CounterService service;

    @BeforeEach
    void setUp() {
        lenient().when(transactionalOperator.transactional(any(Mono.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
        service = new CounterService(databaseClient, transactionalOperator);
    }

    @Test
    @SuppressWarnings("unchecked")
    void increment_upsertsAtomicallyAndReturnsNewValue() {
        DatabaseClient.GenericExecuteSpec upsertSpec = mock(DatabaseClient.GenericExecuteSpec.class);
        DatabaseClient.GenericExecuteSpec selectSpec = mock(DatabaseClient.GenericExecuteSpec.class);
        RowsFetchSpec<Long> selectRows = mock(RowsFetchSpec.class);

        when(databaseClient.sql(contains("INSERT INTO counters"))).thenReturn(upsertSpec);
        when(upsertSpec.bind(anyInt(), any())).thenReturn(upsertSpec);
        when(upsertSpec.then()).thenReturn(Mono.empty());
        when(databaseClient.sql(contains("SELECT value FROM counters"))).thenReturn(selectSpec);
        when(selectSpec.bind(eq(0), eq(CounterService.KEY_PLAYERS))).thenReturn(selectSpec);
        when(selectSpec.map(any(BiFunction.class))).thenReturn(selectRows);
        when(selectRows.one()).thenReturn(Mono.just(13L));

        StepVerifier.create(service.increment(CounterService.KEY_PLAYERS, "5"))
                .expectNext(13L)
                .verifyComplete();

        verify(upsertSpec).bind(0, CounterService.KEY_PLAYERS);
        verify(upsertSpec).bind(1, 5L);
        verify(upsertSpec).bind(2, 5L);
        verify(transactionalOperator).transactional(any(Mono.class));
    }

    @Test
    @SuppressWarnings("unchecked")
    void increment_defaultsNToOne() {
        DatabaseClient.GenericExecuteSpec upsertSpec = mock(DatabaseClient.GenericExecuteSpec.class);
        DatabaseClient.GenericExecuteSpec selectSpec = mock(DatabaseClient.GenericExecuteSpec.class);
        RowsFetchSpec<Long> selectRows = mock(RowsFetchSpec.class);

        when(databaseClient.sql(contains("INSERT INTO counters"))).thenReturn(upsertSpec);
        when(upsertSpec.bind(anyInt(), any())).thenReturn(upsertSpec);
        when(upsertSpec.then()).thenReturn(Mono.empty());
        when(databaseClient.sql(contains("SELECT value FROM counters"))).thenReturn(selectSpec);
        when(selectSpec.bind(eq(0), eq(CounterService.KEY_PLAYERS))).thenReturn(selectSpec);
        when(selectSpec.map(any(BiFunction.class))).thenReturn(selectRows);
        when(selectRows.one()).thenReturn(Mono.just(1L));

        StepVerifier.create(service.increment(CounterService.KEY_PLAYERS, null))
                .expectNext(1L)
                .verifyComplete();

        verify(upsertSpec).bind(1, 1L);
        verify(upsertSpec).bind(2, 1L);
    }

    @Test
    void increment_rejectsInvalidKeyAndN() {
        List<String[]> invalidCalls = List.of(
                new String[]{null, null},
                new String[]{"", null},
                new String[]{"   ", null},
                new String[]{"invalid-key", null},
                new String[]{"q".repeat(CounterService.MAX_KEY_LENGTH + 1), null},
                new String[]{CounterService.KEY_PLAYERS, "0"},
                new String[]{CounterService.KEY_PLAYERS, "-1"},
                new String[]{CounterService.KEY_PLAYERS, "10001"},
                new String[]{CounterService.KEY_PLAYERS, "abc"},
                new String[]{CounterService.KEY_PLAYERS, "1.5"},
                new String[]{CounterService.KEY_PLAYERS, ""},
                new String[]{CounterService.KEY_PLAYERS, "1e2"},
                new String[]{CounterService.KEY_PLAYERS, "999999999999999999999"}
        );

        for (String[] call : invalidCalls) {
            StepVerifier.create(service.increment(call[0], call[1]))
                    .expectErrorSatisfies(err -> {
                        ApiException apiException = assertInstanceOf(ApiException.class, err);
                        assertEquals(400, apiException.status());
                    })
                    .verify();
        }
        verifyNoInteractions(databaseClient);
    }

    @Test
    @SuppressWarnings("unchecked")
    void get_returnsZeroForMissingKey() {
        DatabaseClient.GenericExecuteSpec selectSpec = mock(DatabaseClient.GenericExecuteSpec.class);
        RowsFetchSpec<Long> selectRows = mock(RowsFetchSpec.class);

        when(databaseClient.sql(contains("SELECT value FROM counters"))).thenReturn(selectSpec);
        when(selectSpec.bind(0, CounterService.KEY_PLAYERS)).thenReturn(selectSpec);
        when(selectSpec.map(any(BiFunction.class))).thenReturn(selectRows);
        when(selectRows.one()).thenReturn(Mono.empty());

        StepVerifier.create(service.get(CounterService.KEY_PLAYERS))
                .expectNext(0L)
                .verifyComplete();
    }

    @Test
    @SuppressWarnings("unchecked")
    void get_returnsStoredValue() {
        DatabaseClient.GenericExecuteSpec selectSpec = mock(DatabaseClient.GenericExecuteSpec.class);
        RowsFetchSpec<Long> selectRows = mock(RowsFetchSpec.class);

        when(databaseClient.sql(contains("SELECT value FROM counters"))).thenReturn(selectSpec);
        when(selectSpec.bind(0, CounterService.KEY_PLAYERS)).thenReturn(selectSpec);
        when(selectSpec.map(any(BiFunction.class))).thenReturn(selectRows);
        when(selectRows.one()).thenReturn(Mono.just(42L));

        StepVerifier.create(service.get(CounterService.KEY_PLAYERS))
                .expectNext(42L)
                .verifyComplete();
    }

    @Test
    void get_rejectsInvalidKey() {
        StepVerifier.create(service.get("invalid-key"))
                .expectErrorSatisfies(err -> {
                    ApiException apiException = assertInstanceOf(ApiException.class, err);
                    assertEquals(400, apiException.status());
                })
                .verify();
        verifyNoInteractions(databaseClient);
    }

    @Test
    @SuppressWarnings("unchecked")
    void getAll_returnsThreeAggregateCounters() {
        DatabaseClient.GenericExecuteSpec playersSpec = mock(DatabaseClient.GenericExecuteSpec.class);
        DatabaseClient.GenericExecuteSpec bankruptSpec = mock(DatabaseClient.GenericExecuteSpec.class);
        DatabaseClient.GenericExecuteSpec billionaireSpec = mock(DatabaseClient.GenericExecuteSpec.class);
        RowsFetchSpec<Long> playersRows = mock(RowsFetchSpec.class);
        RowsFetchSpec<Long> bankruptRows = mock(RowsFetchSpec.class);
        RowsFetchSpec<Long> billionaireRows = mock(RowsFetchSpec.class);

        when(databaseClient.sql(contains("SELECT value FROM counters")))
                .thenReturn(playersSpec, bankruptSpec, billionaireSpec);

        when(playersSpec.bind(0, CounterService.KEY_PLAYERS)).thenReturn(playersSpec);
        when(bankruptSpec.bind(0, CounterService.KEY_BANKRUPT)).thenReturn(bankruptSpec);
        when(billionaireSpec.bind(0, CounterService.KEY_BILLIONAIRE)).thenReturn(billionaireSpec);
        when(playersSpec.map(any(BiFunction.class))).thenReturn(playersRows);
        when(bankruptSpec.map(any(BiFunction.class))).thenReturn(bankruptRows);
        when(billionaireSpec.map(any(BiFunction.class))).thenReturn(billionaireRows);
        when(playersRows.one()).thenReturn(Mono.just(150L));
        when(bankruptRows.one()).thenReturn(Mono.just(30L));
        when(billionaireRows.one()).thenReturn(Mono.just(5L));

        StepVerifier.create(service.getAll())
                .assertNext(resp -> {
                    assertEquals(150, resp.players());
                    assertEquals(30, resp.bankrupt());
                    assertEquals(5, resp.billionaire());
                })
                .verifyComplete();
    }

    @Test
    void restart_newServiceInstanceReadsPersistedValueFromSharedStore() {
        // 用共享内存 store 模拟 MySQL 持久化：新建 service 实例等价于服务重启，
        // 计数不保存在 service 字段里，仍能从数据库读回。
        Map<String, Long> persistentStore = new ConcurrentHashMap<>();

        CounterService firstInstance = new CounterService(inMemoryDatabase(persistentStore), transactionalOperator);
        StepVerifier.create(firstInstance.increment(CounterService.KEY_PLAYERS, "2"))
                .expectNext(2L)
                .verifyComplete();
        StepVerifier.create(firstInstance.increment(CounterService.KEY_PLAYERS, null))
                .expectNext(3L)
                .verifyComplete();

        CounterService restartedInstance = new CounterService(inMemoryDatabase(persistentStore), transactionalOperator);
        StepVerifier.create(restartedInstance.get(CounterService.KEY_PLAYERS))
                .expectNext(3L)
                .verifyComplete();
        assertTrue(persistentStore.containsKey(CounterService.KEY_PLAYERS));
    }

    private DatabaseClient inMemoryDatabase(Map<String, Long> store) {
        DatabaseClient db = mock(DatabaseClient.class);
        when(db.sql(anyString())).thenAnswer(invocation -> {
            String sql = invocation.getArgument(0);
            if (sql.contains("INSERT INTO counters")) {
                return inMemoryUpsertSpec(store);
            }
            if (sql.contains("SELECT value FROM counters")) {
                return inMemorySelectSpec(store);
            }
            throw new IllegalArgumentException("Unexpected SQL: " + sql);
        });
        return db;
    }

    @SuppressWarnings("unchecked")
    private DatabaseClient.GenericExecuteSpec inMemoryUpsertSpec(Map<String, Long> store) {
        DatabaseClient.GenericExecuteSpec spec = mock(DatabaseClient.GenericExecuteSpec.class);
        List<Object> bindings = new ArrayList<>();
        when(spec.bind(anyInt(), any())).thenAnswer(invocation -> {
            bindings.add(invocation.getArgument(1));
            return spec;
        });
        when(spec.then()).thenReturn(Mono.fromRunnable(() -> {
            String key = (String) bindings.get(0);
            long delta = ((Number) bindings.get(1)).longValue();
            synchronized (store) {
                store.merge(key, delta, Long::sum);
            }
        }));
        return spec;
    }

    @SuppressWarnings("unchecked")
    private DatabaseClient.GenericExecuteSpec inMemorySelectSpec(Map<String, Long> store) {
        DatabaseClient.GenericExecuteSpec spec = mock(DatabaseClient.GenericExecuteSpec.class);
        String[] keyHolder = new String[1];
        when(spec.bind(anyInt(), any())).thenAnswer(invocation -> {
            keyHolder[0] = (String) invocation.getArgument(1);
            return spec;
        });
        RowsFetchSpec<Long> rows = mock(RowsFetchSpec.class);
        when(spec.map(any(BiFunction.class))).thenAnswer(invocation -> {
            BiFunction<Row, RowMetadata, Long> mapper = invocation.getArgument(0);
            when(rows.one()).thenReturn(Mono.defer(() -> {
                Long value;
                synchronized (store) {
                    value = store.get(keyHolder[0]);
                }
                if (value == null) {
                    return Mono.empty();
                }
                Row row = mock(Row.class);
                when(row.get("value")).thenReturn(value);
                return Mono.just(mapper.apply(row, mock(RowMetadata.class)));
            }));
            return rows;
        });
        return spec;
    }
}
