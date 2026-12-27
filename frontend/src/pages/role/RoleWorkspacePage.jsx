import { useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const copy = {
  CUSTOMER: {
    title: 'Customer workspace',
    text: 'Customer profile and order experiences are not yet implemented. Authentication, restaurant browsing and the documented order APIs are ready for the next frontend prompt.',
  },
  RESTAURANT: {
    title: 'Restaurant workspace',
    text: 'Restaurant operations are not yet implemented. The next frontend prompt can use the documented mine-profile, restaurant and menu endpoints.',
  },
  RIDER: {
    title: 'Rider workspace',
    text: 'Rider profile, availability, GPS and offer experiences are not yet implemented. The documented Socket.IO and rider APIs are ready for the next frontend prompt.',
  },
  ADMIN: {
    title: 'Admin workspace',
    text: 'Admin dashboards are not yet implemented. The documented operations delay endpoint is available for a later frontend prompt.',
  },
};

export default function RoleWorkspacePage() {
  const { user } = useAuth();
  const { role } = useParams();
  const content = copy[role] || copy[user?.role];
  return (
    <section className="workspace-placeholder">
      <span className="eyebrow">Tomato Live workspace</span>
      <h1>{content?.title || 'Workspace'}</h1>
      <p>{content?.text || 'No workspace is available for this account role.'}</p>
    </section>
  );
}
