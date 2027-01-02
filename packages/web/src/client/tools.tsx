import { Toggle } from "@scryflow/ui/toggle";
import { Toolbar, ToolbarButton } from "@scryflow/ui/toolbar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@scryflow/ui/tooltip";
import { Icon } from "./react.tsx";

export interface Tools {
  commenting: boolean;
  overview: boolean;
  comment: () => void;
  look: () => void;
}

export function Bar({ commenting, overview, comment, look }: Tools) {
  return (
    <Toolbar aria-label="Tools">
      <Tooltip>
        <TooltipTrigger
          render={
            <Toggle pressed={commenting} onPressedChange={comment}>
              <Icon name="comment" />
              Comment
            </Toggle>
          }
        />
        <TooltipContent>
          <kbd>⌥C</kbd>
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={
            <ToolbarButton onClick={look}>
              <Icon name={overview ? "cursor" : "board"} />
              {overview ? "Back to app" : "Overview"}
            </ToolbarButton>
          }
        />
        <TooltipContent>
          <kbd>⌥V</kbd>
        </TooltipContent>
      </Tooltip>
    </Toolbar>
  );
}

export function Zoom({ zoom }: { zoom: (by: number) => void }) {
  return (
    <div className="corner bottom p-0">
      <Toolbar aria-label="Zoom">
        <Tooltip>
          <TooltipTrigger
            render={
              <ToolbarButton
                aria-label="Zoom out"
                onClick={() => zoom(1 / 1.25)}
              >
                <Icon name="less" />
              </ToolbarButton>
            }
          />
          <TooltipContent>
            Zoom out<kbd className="opacity-60">−</kbd>
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <ToolbarButton aria-label="Zoom in" onClick={() => zoom(1.25)}>
                <Icon name="more" />
              </ToolbarButton>
            }
          />
          <TooltipContent>
            Zoom in<kbd className="opacity-60">+</kbd>
          </TooltipContent>
        </Tooltip>
      </Toolbar>
    </div>
  );
}
