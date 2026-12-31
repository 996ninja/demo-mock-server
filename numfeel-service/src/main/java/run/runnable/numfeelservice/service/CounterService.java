package run.runnable.numfeelservice.service;

import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.reactive.TransactionalOperator;
import reactor.core.publisher.Mono;
import run.runnable.numfeelservice.controller.dto.UtilityResponses.StatsProxyGetAllResponse;
import run.runnable.numfeelservice.web.ApiException;

import java.util.Set;

/**
 * 统计计数器业务逻辑（原统计代理上游 /counter 接口的内部实现）。
 * <p>
 * 计数持久化在现有 MySQL {@code counters} 表中，服务重启后仍保留；
 * incr 使用单条 upsert 原子累加，并与随后的查询放在同一事务中返回本次累加后的值。
 */
@Service
public class CounterService {

    /** key 最大长度，与前端约定及原 cfapi /counter 保持一致。 */
    static final int MAX_KEY_LENGTH = 200;

    /** 单次递增上限。 */
    static final int MAX_INCREMENT = 10000;

    private static final String KEY_PREFIX = "wealth-btn-";
    public static final String KEY_PLAYERS = KEY_PREFIX + "players";
    public static final String KEY_BANKRUPT = KEY_PREFIX + "bankrupt";
    public static final String KEY_BILLIONAIRE = KEY_PREFIX + "billionaire";

    private static final String GAMBLER_PREFIX = "gambler-ruin-";
    public static final String KEY_GAMBLER_PLAYERS = GAMBLER_PREFIX + "players";
    public static final String KEY_GAMBLER_BANKRUPT = GAMBLER_PREFIX + "bankrupt";
    public static final String KEY_GAMBLER_SUCCESS = GAMBLER_PREFIX + "success";
    public static final String KEY_GAMBLER_TOTAL_BETS = GAMBLER_PREFIX + "total-bets";
    public static final String KEY_GAMBLER_MAX_BETS = GAMBLER_PREFIX + "max-bets";

    public static final String KEY_QUANTUM_LOTTERY_TOTAL = "quantum-lottery-total";
    public static final String KEY_QUANTUM_LOTTERY_TODAY_PREFIX = "quantum-lottery-today-";
    public static final String KEY_QUANTUM_LOTTERY_USERS = "quantum-lottery-users";

    private static final String DOOMSDAY_PREFIX = "doomsday-btn-";
    public static final String KEY_DOOMSDAY_PRESS = DOOMSDAY_PREFIX + "press";
    public static final String KEY_DOOMSDAY_USERS = DOOMSDAY_PREFIX + "users";

    private static final String KELLY_PREFIX = "kelly-criterion-";
    public static final String KEY_KELLY_SIMS = KELLY_PREFIX + "sims";
    public static final String KEY_KELLY_USERS = KELLY_PREFIX + "users";
    public static final String KEY_KELLY_BATCH_SIMS = KELLY_PREFIX + "batch-sims";

    private static final String ATTENTION_PREFIX = "attention-challenge-";
    public static final String KEY_ATTENTION_PLAYERS = ATTENTION_PREFIX + "players";
    public static final String KEY_ATTENTION_COMPLETED = ATTENTION_PREFIX + "completed";
    public static final String KEY_ATTENTION_TOTAL_SCORE = ATTENTION_PREFIX + "total-score";
    public static final String KEY_ATTENTION_BEST_SCORE = ATTENTION_PREFIX + "best-score";
    public static final String KEY_ATTENTION_FASTEST_RT = ATTENTION_PREFIX + "fastest-rt";

    private static final Set<String> EXACT_KEYS = Set.of(
            KEY_PLAYERS, KEY_BANKRUPT, KEY_BILLIONAIRE,
            KEY_GAMBLER_PLAYERS, KEY_GAMBLER_BANKRUPT, KEY_GAMBLER_SUCCESS,
            KEY_GAMBLER_TOTAL_BETS, KEY_GAMBLER_MAX_BETS,
            KEY_QUANTUM_LOTTERY_TOTAL, KEY_QUANTUM_LOTTERY_USERS,
            KEY_DOOMSDAY_PRESS, KEY_DOOMSDAY_USERS,
            KEY_KELLY_SIMS, KEY_KELLY_USERS, KEY_KELLY_BATCH_SIMS,
            KEY_ATTENTION_PLAYERS, KEY_ATTENTION_COMPLETED, KEY_ATTENTION_TOTAL_SCORE,
            KEY_ATTENTION_BEST_SCORE, KEY_ATTENTION_FASTEST_RT
    );

    private static final String UPSERT_SQL = """
            INSERT INTO counters (counter_key, value)
            VALUES (?, ?)
            ON DUPLICATE KEY UPDATE value = value + ?
            """;

    private static final String SELECT_SQL =
            "SELECT value FROM counters WHERE counter_key = ?";

    private final DatabaseClient databaseClient;
    private final TransactionalOperator transactionalOperator;

    public CounterService(DatabaseClient databaseClient, TransactionalOperator transactionalOperator) {
        this.databaseClient = databaseClient;
        this.transactionalOperator = transactionalOperator;
    }

    /**
     * 原子递增计数器并返回累加后的新值；key 不存在时从 0 开始加 n。
     *
     * @param key    计数器 key
     * @param nParam 递增量参数，缺省为 1，合法范围 1..10000
     * @return 累加后的新值
     */
    public Mono<Long> increment(String key, String nParam) {
        if (!isValidKey(key)) {
            return Mono.error(ApiException.badRequest("Invalid key"));
        }
        Integer increment = parseIncrement(nParam);
        if (increment == null) {
            return Mono.error(ApiException.badRequest("Invalid n"));
        }
        long delta = increment;
        Mono<Long> operation = databaseClient.sql(UPSERT_SQL)
                .bind(0, key)
                .bind(1, delta)
                .bind(2, delta)
                .then()
                .then(selectValue(key));
        return transactionalOperator.transactional(operation);
    }

    /**
     * 读取计数器当前值；key 不存在返回 0。
     *
     * @param key 计数器 key
     * @return 当前值，不存在为 0
     */
    public Mono<Long> get(String key) {
        if (!isValidKey(key)) {
            return Mono.error(ApiException.badRequest("Invalid key"));
        }
        return selectValue(key);
    }

    /**
     * 查询财富按钮三个聚合计数。
     *
     * @return 聚合计数响应
     */
    public Mono<StatsProxyGetAllResponse> getAll() {
        return Mono.zip(
                        get(KEY_PLAYERS),
                        get(KEY_BANKRUPT),
                        get(KEY_BILLIONAIRE))
                .map(tuple -> new StatsProxyGetAllResponse(
                        tuple.getT1().intValue(),
                        tuple.getT2().intValue(),
                        tuple.getT3().intValue()));
    }

    private Mono<Long> selectValue(String key) {
        return databaseClient.sql(SELECT_SQL)
                .bind(0, key)
                .map((row, metadata) -> ((Number) row.get("value")).longValue())
                .one()
                .defaultIfEmpty(0L);
    }

    private static Integer parseIncrement(String raw) {
        if (raw == null) {
            return 1;
        }
        if (!raw.matches("\\d+")) {
            return null;
        }
        try {
            long value = Long.parseLong(raw);
            if (value < 1 || value > MAX_INCREMENT) {
                return null;
            }
            return (int) value;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static boolean isValidKey(String key) {
        if (key == null || key.isBlank() || key.length() > MAX_KEY_LENGTH) {
            return false;
        }
        return EXACT_KEYS.contains(key) || key.startsWith(KEY_QUANTUM_LOTTERY_TODAY_PREFIX);
    }
}
