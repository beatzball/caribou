import { customElement } from 'lit/decorators.js'
import { definePageData } from '@beatzball/litro'
import { followsPageData, type FollowsPageData } from '../../server/lib/follows-page-data.js'
import { FollowsPage } from '../../components/_follows-page.js'

export const pageData = definePageData<FollowsPageData>(followsPageData)

@customElement('page-handle-followers')
export class FollowersPage extends FollowsPage {
  protected readonly list = 'followers' as const
}

export default FollowersPage
