import {Navigate} from 'react-router';
import {SuperAdminTeam} from './SuperAdminTeam';
export function SuperAdminWorkers(){return <SuperAdminTeam/>;}
export function SuperAdminWorkerRoles(){return <SuperAdminTeam rolesView/>;}
export function SuperAdminWorkerDetail(){return <Navigate to="/superadmin/workers" replace/>;}
