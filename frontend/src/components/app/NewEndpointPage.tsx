import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { createEndpoint, getEndpointOptions, type EndpointInput } from '../../lib/endpoints';
import { Card, LoadError, PageHeader, Skeleton } from './ui';
import EndpointForm from './EndpointForm';

export const NewEndpointPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const options = useQuery({ queryKey: ['endpointOptions'], queryFn: getEndpointOptions });
  const create = useMutation({
    mutationFn: (input: EndpointInput) => createEndpoint(input),
    onSuccess: ({ endpoint, key }) => {
      queryClient.invalidateQueries({ queryKey: ['endpoints'] });
      // The key travels in navigation state only: it is shown once on the next
      // page and never stored anywhere in the browser.
      navigate(`/endpoints/${endpoint.id}`, { state: { newKey: key } });
    },
  });

  return (
    <>
      <PageHeader
        title="New endpoint"
        sub="Describe the agent. You can change all of this later; the key stays the same."
        back={<Link to="/endpoints" className="k-meta" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><ArrowLeft size={14} strokeWidth={1.5} /> Endpoints</Link>}
      />
      {options.isError ? <LoadError what="the options" error={options.error} retry={() => options.refetch()} />
        : options.isLoading ? <Skeleton h={320} />
          : (
            <Card style={{ maxWidth: 760 }}>
              <EndpointForm options={options.data!} submitLabel="Create endpoint" busy={create.isPending}
                error={(create.error as Error)?.message} onSubmit={input => create.mutate(input)} onCancel={() => navigate('/endpoints')} />
            </Card>
          )}
    </>
  );
};

export default NewEndpointPage;
