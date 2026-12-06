import { useNavigate } from "react-router";
import { SupportChatPanel } from "../components/SupportChatPanel";

export function SupportChatPage() {
  const navigate = useNavigate();

  return (
    <div className="cx-page sc-host">
      <div className="sc-host-wrap">
        <SupportChatPanel
          layout="page"
          sheetOpen
          onClose={() => navigate("/dashboard")}
          className="sc-host-panel"
        />
      </div>
    </div>
  );
}
