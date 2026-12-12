import { Component } from '@angular/core';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';

@Component({
  selector: 'app-conversation-empty',
  imports: [EmptyState],
  template: `
    <div class="flex h-full items-center justify-center bg-canvas">
      <ui-empty-state icon="chat" title="Pick a conversation"
                      description="Select a thread from the list. New messages arrive automatically." />
    </div>
  `,
  // Routed into the shell's <main> as a flex item; see ConversationThread for why the host
  // needs sizing of its own.
  host: { class: 'flex min-h-0 flex-1 flex-col' },
})
export class ConversationEmpty {}
