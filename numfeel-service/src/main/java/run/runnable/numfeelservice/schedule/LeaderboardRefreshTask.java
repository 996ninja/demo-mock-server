package run.runnable.numfeelservice.schedule;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import run.runnable.numfeelservice.service.LeaderboardService;

/**
 * 排行榜快照预热 / 刷新定时任务。
 * <p>
 * 启动后 3 秒尽快预热一次；之后每 10 分钟强制刷新一次快照
 * （快照目标新鲜度 15 分钟，见 {@link LeaderboardService}）。
 * 使用 {@link LeaderboardService#refreshLeaderboard()} 真正绕过旧快照拉取 Umami，
 * 失败时保留旧快照并记录日志。
 */
@Component
public class LeaderboardRefreshTask {

    private static final Logger log = LoggerFactory.getLogger(LeaderboardRefreshTask.class);

    private final LeaderboardService leaderboardService;

    /**
     * 构造定时刷新任务。
     *
     * @param leaderboardService 排行榜服务
     */
    public LeaderboardRefreshTask(LeaderboardService leaderboardService) {
        this.leaderboardService = leaderboardService;
    }

    /** 与快照新鲜度目标（15 分钟）匹配的强制刷新间隔：每 10 分钟刷新一次。 */
    @Scheduled(initialDelay = 1000 * 3, fixedRate = 1000 * 60 * 10)
    public void refresh() {
        leaderboardService.refreshLeaderboard()
                .subscribe(
                        resp -> log.info("Leaderboard snapshot refreshed: 24h={}, 7d={}, 30d={}, all={}, updatedAt={}",
                                resp.last24Hours().size(), resp.last7Days().size(),
                                resp.last30Days().size(), resp.allTime().size(), resp.updatedAt()),
                        err -> log.warn("Leaderboard scheduled refresh failed: {}", err.getMessage())
                );
    }
}
