import { Link } from "@tanstack/react-router";
import { applications } from "@/lib/applications";
import { ArrowUpRight, Clock } from "lucide-react";

export function Applications({ organisationId }: { organisationId?: string }) {
  return (
    <div className="application-directory">
      {applications.map(({ name, detail, icon: Icon, category, ...application }) => (
        <article className="application-entry" key={name}>
          <div className="app-tile-icon">
            <Icon />
          </div>
          {"path" in application ? (
            <span className="status-tag">
              <ArrowUpRight size={12} />
              Available
            </span>
          ) : (
            <span className="status-tag">
              <Clock size={12} />
              Coming soon
            </span>
          )}
          <small>{category}</small>
          <h2>{name}</h2>
          <p>{detail}</p>
          {"path" in application && (
            <ButtonLink path={application.path} {...(organisationId ? { organisationId } : {})} />
          )}
        </article>
      ))}
    </div>
  );
}
function ButtonLink({ path, organisationId }: { path: "/books"; organisationId?: string }) {
  return (
    <Link
      className="application-open"
      to={path}
      search={organisationId ? { org: organisationId } : {}}
    >
      Open Books
      <ArrowUpRight size={14} />
    </Link>
  );
}
