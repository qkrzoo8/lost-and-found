// 관리자 통계: 월별 등록·인계 수, 반환율, 종류별 개수
function createStats(db) {
  // 최근 months 개월의 'YYYY-MM' 목록 (오래된 달부터)
  function lastMonths(months, now = new Date()) {
    const out = [];
    for (let i = months - 1; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      out.push(d.toISOString().slice(0, 7));
    }
    return out;
  }

  function summary({ months = 6 } = {}) {
    const byStatus = Object.fromEntries(['STORED', 'PENDING_HANDOVER', 'HANDED_OVER', 'DISPOSED'].map((s) => [s, 0]));
    for (const r of db.prepare('SELECT status, COUNT(*) AS n FROM items GROUP BY status').all()) byStatus[r.status] = r.n;
    const total = Object.values(byStatus).reduce((a, b) => a + b, 0);
    const closed = byStatus.HANDED_OVER + byStatus.DISPOSED;

    const registered = Object.fromEntries(db.prepare("SELECT strftime('%Y-%m', created_at) AS m, COUNT(*) AS n FROM items GROUP BY m").all().map((r) => [r.m, r.n]));
    const returned = Object.fromEntries(db.prepare("SELECT strftime('%Y-%m', closed_at) AS m, COUNT(*) AS n FROM items WHERE status = 'HANDED_OVER' GROUP BY m").all().map((r) => [r.m, r.n]));

    return {
      total,
      by_status: byStatus,
      // 반환율: 끝난(인계 완료 + 폐기) 물건 가운데 주인에게 돌아간 비율. 끝난 물건이 없으면 null
      return_rate: closed ? Math.round((byStatus.HANDED_OVER / closed) * 1000) / 10 : null,
      monthly: lastMonths(months).map((m) => ({ month: m, registered: registered[m] || 0, returned: returned[m] || 0 })),
      by_category: db.prepare('SELECT category, COUNT(*) AS n FROM items GROUP BY category ORDER BY n DESC, category').all(),
      open_reports: db.prepare("SELECT COUNT(*) AS n FROM lost_reports WHERE status = 'OPEN'").get().n,
    };
  }

  return { summary, lastMonths };
}

module.exports = { createStats };
