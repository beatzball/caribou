import { customElement } from 'lit/decorators.js'
import { definePageData } from '@beatzball/litro'
import { followsPageData, type FollowsPageData } from '../../server/lib/follows-page-data.js'
import { FollowsPage } from '../../components/_follows-page.js'

export const pageData = definePageData<FollowsPageData>(followsPageData)

@customElement('page-handle-following')
export class FollowingPage extends FollowsPage {
  protected readonly list = 'following' as const
}

export default FollowingPage
