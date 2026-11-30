import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { listAllSessions } from '../../lib/endpoints';
import { Card, Empty, LoadError, PageHeader, Skeleton, StatusPill } from './ui';
import { minutes, when } from './format';

/** Every conversation on your endpoints, newest first, with its transcript. */
export const SessionsPage: React.FC = () => {
  const sessions = useQuery({ queryKey: ['allSessions'], queryFn: listAllSessions });
  const header = <PageHeader title="Sessions" sub="Every conversation on your endpoints, with what was said." />;

  if (sessions.isError) return <>{header}<LoadError what="sessions" error={sessions.error} retry={() => sessions.refetch()} /></>;
  if (sessions.isLoading) return <>{header}<Skeleton h={240} /></>;
  const list = sessions.data!;
  const total = list.reduce((sum, s) => sum + s.seconds, 0);

  return (
    <>
      {header}
      {list.length === 0 ? (
        <Empty title="No sessions yet" body={<>Open an endpoint and use <b style={{ fontWeight: 525 }}>Test</b>, or connect from your app.</>}
          action={<Link to="/endpoints" className="k-btn k-btn--soft">Go to endpoints</Link>} />
      ) : (
        <>
          <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', marginBottom: 16 }}>
            <Card><div className="k-stat-value">{list.length}</div><div className="k-meta">recent sessions</div></Card>
            <Card><div className="k-stat-value">{minutes(total)}</div><div className="k-meta">talked</div></Card>
          </div>
          <Card style={{ padding: '16px 8px', overflowX: 'auto' }}>
            <table className="k-table">
              <thead><tr><th>Endpoint</th><th>Started</th><th>Length</th><th>Status</th><th>Transcript</th></tr></thead>
              <tbody>
                {list.map(s => (
                  <tr key={s.id}>
                    <td>{s.endpointId ? <Link to={`/endpoints/${s.endpointId}`} className="k-link">{s.endpointName}</Link> : s.endpointName}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{when(s.startedAt)}</td>
                    <td>{minutes(s.seconds)}</td>
                    <td><StatusPill status={s.status} /></td>
                    <td style={{ maxWidth: 420 }}>
                      {s.transcript.trim()
                        ? <details><summary className="k-link" style={{ cursor: 'pointer' }}>Read</summary><pre className="k-body" style={{ whiteSpace: 'pre-wrap', marginTop: 8, fontFamily: 'inherit' }}>{s.transcript.trim()}</pre></details>
                        : <span className="k-meta">None</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </>
  );
};

export default SessionsPage;
