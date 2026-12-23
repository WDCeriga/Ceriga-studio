import type { DesignElement } from '../../PrintStudioEditor';
import { StudioFold } from '../../shell/StudioControls';
import './image-looks.css';

/** The original picture and each AI change to it. Effects, size and crop carry over when another one is chosen. */
export function ImageVersions({ element, update }: { element: DesignElement; update: (patch: Partial<DesignElement>) => void }) {
  const versions = element.imageVersions ?? [];
  if (versions.length < 2) return null;
  const at = versions.findLastIndex(version => version.content === element.content);
  return <StudioFold title="Versions" rowHeight={40} open value={at < 0 ? undefined : versions[at].label}>
    <div className="cx-versions" role="group" aria-label="Picture versions">{versions.map((version, index) => <button key={index} type="button" aria-pressed={index === at} onClick={() => update({ content: version.content, imagePixels: version.pixels })}><img src={version.content} alt="" /><span>{version.label}</span></button>)}</div>
  </StudioFold>;
}
